-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

port module Flow exposing (main)

{-| The Flow board: one project's staged tickets, one column per flow stage.

The bucket pages answer "what do I do today"; this one answers "where is each
ticket of this project". Rows come from `GET /api/v1/flow?project=`, which sends
one column per stage — empty ones too, so the board's shape never depends on
what happens to be in flight. The page keeps no copy of the stage list: columns
render in the order they arrive, and the stage after a column is read from the
payload's `flowStages`.

Each ticket is a compact tile rather than a catalog-table row: a column is too
narrow for the table's cells, and a tile only needs to say what the ticket is,
which card it belongs to, whether someone other than the stage's own default
is holding it up, and how to move it on.

The project and the card filter both live in the address bar (`?project=`,
`&card=`), the card through the `pushQuery` port, so a refresh or a copied link
reopens the same board.

-}

import Api
import Browser
import Catalog
import Html exposing (Html, a, button, div, h1, h2, li, ol, p, section, span, text, ul)
import Html.Attributes exposing (attribute, class, classList, disabled, href, title, type_)
import Html.Events exposing (onClick)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Ui
import Url



-- MODEL


type alias Ticket =
    { task : Catalog.Task
    , blocked : Bool
    , cardUuid : Maybe String
    }


type alias Column =
    { stage : String
    , tickets : List Ticket
    }


type alias Card =
    { uuid : String
    , desc : String
    , count : Int
    }


type alias FlowProject =
    { name : String
    , count : Int
    }


type alias Payload =
    { flowStages : List String
    , projects : List FlowProject
    , cards : List Card
    , columns : List Column
    }


type alias Query =
    { project : Maybe String
    , card : Maybe String
    }


type alias State =
    { query : Query
    , payload : Payload
    , busyId : Maybe String
    , banner : Maybe Ui.Banner
    }


type Model
    = Loading Query
    | Failed String
    | Loaded State


type alias Flags =
    { search : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    let
        query =
            queryFrom flags.search
    in
    ( Loading query, fetch query )


queryFrom : String -> Query
queryFrom search =
    let
        params =
            search
                |> String.dropLeft 1
                |> String.split "&"
                |> List.filterMap
                    (\pair ->
                        case String.split "=" pair of
                            [ key, value ] ->
                                Just ( key, Maybe.withDefault value (Url.percentDecode value) )

                            _ ->
                                Nothing
                    )

        param key =
            params |> List.filter (\( k, _ ) -> k == key) |> List.head |> Maybe.map Tuple.second
    in
    { project = param "project" |> Maybe.andThen nonEmpty
    , card = param "card" |> Maybe.andThen nonEmpty
    }


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw



-- PORTS


port pushQuery : String -> Cmd msg



-- UPDATE


type Msg
    = GotBoard (Result Http.Error Payload)
    | SetCard String
    | Advance String String
    | Advanced (Result Http.Error ())


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotBoard (Ok payload), Loading query ) ->
            ( Loaded { query = query, payload = payload, busyId = Nothing, banner = Nothing }, Cmd.none )

        ( GotBoard (Err err), Loading _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( GotBoard (Ok payload), Loaded state ) ->
            ( Loaded { state | payload = payload, busyId = Nothing }, Cmd.none )

        ( GotBoard (Err err), Loaded state ) ->
            ( withBanner state (Api.httpErrorLabel err), Cmd.none )

        ( SetCard raw, Loaded state ) ->
            let
                query =
                    state.query

                next =
                    { query | card = nonEmpty raw }
            in
            ( Loaded { state | query = next, banner = Nothing }
            , Cmd.batch [ pushQuery (queryFor next), fetch next ]
            )

        ( Advance uuid stage, Loaded state ) ->
            ( Loaded { state | busyId = Just uuid, banner = Nothing }
            , Api.setFlowStage Advanced uuid stage
            )

        ( Advanced (Ok ()), Loaded state ) ->
            ( model, fetch state.query )

        ( Advanced (Err err), Loaded state ) ->
            ( withBanner state (Api.httpErrorLabel err), Cmd.none )

        _ ->
            ( model, Cmd.none )


withBanner : State -> String -> Model
withBanner state message =
    Loaded { state | busyId = Nothing, banner = Just (Ui.warn message) }


queryFor : Query -> String
queryFor query =
    encodeQuery
        (List.filterMap identity
            [ query.project |> Maybe.map (\name -> "project=" ++ Url.percentEncode name)
            , query.card |> Maybe.map (\uuid -> "card=" ++ Url.percentEncode uuid)
            ]
        )


encodeQuery : List String -> String
encodeQuery params =
    if List.isEmpty params then
        ""

    else
        "?" ++ String.join "&" params



-- HTTP


fetch : Query -> Cmd Msg
fetch query =
    Api.getTasks GotBoard payloadDecoder ("/api/v1/flow" ++ queryFor query)


payloadDecoder : D.Decoder Payload
payloadDecoder =
    D.succeed Payload
        |> required "flowStages" (D.list D.string)
        |> required "projects" (D.list flowProjectDecoder)
        |> required "cards" (D.list cardDecoder)
        |> required "columns" (D.list columnDecoder)


flowProjectDecoder : D.Decoder FlowProject
flowProjectDecoder =
    D.map2 FlowProject
        (D.field "name" D.string)
        (D.field "count" D.int)


cardDecoder : D.Decoder Card
cardDecoder =
    D.map3 Card
        (D.field "uuid" D.string)
        (D.field "desc" D.string)
        (D.field "count" D.int)


columnDecoder : D.Decoder Column
columnDecoder =
    D.map2 Column
        (D.field "stage" D.string)
        (D.field "tasks" (D.list ticketDecoder))


{-| A board row is a catalog row plus the two fields only the board sends. -}
ticketDecoder : D.Decoder Ticket
ticketDecoder =
    D.map3 Ticket
        Catalog.taskDecoder
        (D.field "blocked" D.bool)
        (D.field "cardUuid" (D.nullable D.string))



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading _ ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            case state.query.project of
                Just project ->
                    boardView state project

                Nothing ->
                    pickerView state.payload.projects


pickerView : List FlowProject -> Html Msg
pickerView projects =
    div [ class "stack" ]
        [ h1 [] [ text "Flow" ]
        , if List.isEmpty projects then
            p [ class "flow-empty js-flow-no-projects" ] [ text "No project has open flow work." ]

          else
            ul [ class "stack js-flow-projects" ] (List.map projectEntry projects)
        ]


projectEntry : FlowProject -> Html Msg
projectEntry project =
    li []
        [ a [ class "js-flow-project", href (boardHref project.name) ] [ text project.name ]
        , span [ class "text-caption text-fg-2" ] [ text (" " ++ ticketCountLabel project.count) ]
        ]


boardHref : String -> String
boardHref project =
    "/flow.html?project=" ++ Url.percentEncode project


boardView : State -> String -> Html Msg
boardView state project =
    div [ class "stack" ]
        [ h1 [ class "js-flow-title" ] [ text project ]
        , toolbarView state
        , case state.banner of
            Just b ->
                Ui.bannerView b

            Nothing ->
                Ui.hiddenBannerView
        , div [ class "flow-board js-flow-board" ]
            (List.map (columnView state) state.payload.columns)
        ]


isClosed : Ticket -> Bool
isClosed ticket =
    ticket.task.doneISO /= Nothing


toolbarView : State -> Html Msg
toolbarView state =
    div [ class "toolbar" ]
        [ a [ class "btn ghost js-flow-all-projects", href "/flow.html" ] [ Ui.icon "arrow-left", text "All projects" ]
        , Catalog.selectControl "card"
            SetCard
            (( "", "All cards" ) :: List.map cardOption state.payload.cards)
            (selectedCard state)
        , span [ class "text-caption text-fg-2 js-flow-total" ]
            [ text (ticketCountLabel (List.sum (List.map (List.length << .tickets) state.payload.columns))) ]
        ]


{-| The option to show as chosen. `?card=` may hold a uuid prefix (the server
filters by prefix), while the options carry full uuids, so match by prefix.
-}
selectedCard : State -> String
selectedCard state =
    case state.query.card of
        Just prefix ->
            state.payload.cards
                |> List.filter (\card -> String.startsWith prefix card.uuid)
                |> List.head
                |> Maybe.map .uuid
                |> Maybe.withDefault prefix

        Nothing ->
            ""


cardOption : Card -> ( String, String )
cardOption card =
    ( card.uuid, card.desc ++ " (" ++ String.fromInt card.count ++ ")" )


ticketCountLabel : Int -> String
ticketCountLabel n =
    String.fromInt n
        ++ (if n == 1 then
                " ticket"

            else
                " tickets"
           )


columnView : State -> Column -> Html Msg
columnView state column =
    let
        next =
            stageAfter column.stage state.payload.flowStages
    in
    section [ class "flow-column js-flow-column", attribute "data-stage" column.stage ]
        [ Html.header [ class "flow-column-head" ]
            [ h2 [ class "flow-column-title js-flow-stage" ] [ text column.stage ]
            , span [ class "flow-count js-flow-count" ] [ text (String.fromInt (List.length column.tickets)) ]
            ]
        , if List.isEmpty column.tickets then
            p [ class "flow-empty" ] [ text "Nothing here." ]

          else
            ol [ class "flow-tiles" ] (List.map (tileView state next) column.tickets)
        ]


{-| The stage an Advance moves a ticket to; the last stage has nowhere to go. -}
stageAfter : String -> List String -> Maybe String
stageAfter stage stages =
    case stages of
        [] ->
            Nothing

        s :: rest ->
            if s == stage then
                List.head rest

            else
                stageAfter stage rest


tileView : State -> Maybe String -> Ticket -> Html Msg
tileView state next ticket =
    let
        t =
            ticket.task

        closed =
            isClosed ticket
    in
    li
        [ class "flow-tile js-flow-tile"
        , classList [ ( "is-done", closed ), ( "is-blocked", ticket.blocked ) ]
        , attribute "data-uuid" t.uuid
        ]
        [ span [ class "flow-tile-title desc" ] [ text t.desc ]
        , div [ class "flow-tile-meta" ]
            [ span [ class "flow-tile-id" ] [ text t.shortUuid ]
            , projectChip t.project
            , cardLink state.payload.cards ticket.cardUuid
            ]
        , blockedBadge ticket
        , if closed then
            text ""

          else
            advanceButton state.busyId next t.uuid
        ]


projectChip : Maybe String -> Html msg
projectChip project =
    case project of
        Just name ->
            span [ class "pill project" ] [ text name ]

        Nothing ->
            text ""


{-| The card a ticket hangs off. A parent the server did not list as a card (it
names no task) gets no link, since there is no card page to open. -}
cardLink : List Card -> Maybe String -> Html msg
cardLink cards cardUuid =
    case cardUuid |> Maybe.andThen (\uuid -> List.head (List.filter (\c -> c.uuid == uuid) cards)) of
        Just card ->
            -- The name truncates in a narrow column; the title keeps it readable.
            a [ class "flow-tile-card js-flow-card", href ("/card.html?id=" ++ card.uuid), title card.desc ] [ text card.desc ]

        Nothing ->
            text ""


blockedBadge : Ticket -> Html msg
blockedBadge ticket =
    if ticket.blocked then
        span [ class "pill warn justify-self-start js-flow-blocked" ]
            [ text ("Blocked on " ++ Maybe.withDefault "someone" ticket.task.waitingOn) ]

    else
        text ""


advanceButton : Maybe String -> Maybe String -> String -> Html Msg
advanceButton busyId next uuid =
    case next of
        Just stage ->
            button
                [ class "btn ghost flow-advance js-flow-advance"
                , type_ "button"
                , disabled (busyId == Just uuid)
                , onClick (Advance uuid stage)
                ]
                [ Ui.icon "arrow-right", text ("Advance to " ++ stage) ]

        Nothing ->
            text ""


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
