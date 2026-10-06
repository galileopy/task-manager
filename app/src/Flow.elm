-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

port module Flow exposing (main)

{-| The Flow board: every staged ticket, one column per flow stage.

The bucket pages answer "what do I do today"; this one answers "where is each
ticket". Rows come from `GET /api/v1/flow`, which sends the ordered stages,
every card that parents a ticket, and one column per stage — empty ones too, so
the board's shape never depends on what happens to be in flight. The page keeps
no copy of the stage list: columns render in the order they arrive, and the
stage after a column is read from the payload's `flowStages`.

Each ticket is a compact tile rather than a catalog-table row: a column is too
narrow for the table's cells, and a tile only needs to say what the ticket is,
which card it belongs to, whether someone other than the stage's own default
is holding it up, and how to move it on.

Two controls, both kept in the address bar through the `pushQuery` port so a
refresh or a copied link reopens the same board. The card filter narrows on the
server (`?card=`). "Hide finished projects" is on by default (`&finished=show`
turns it off) and narrows here: a
tile stays while some open tile on the loaded board shares its project, so a
project with open work keeps its merged tiles, and tiles with no project count
as one project. Under a card filter only that card's tiles are loaded, so
"finished" is judged within the card.

-}

import Api
import Browser
import Catalog
import Html exposing (Html, a, button, div, h2, li, ol, p, section, span, text)
import Html.Attributes exposing (attribute, checked, class, classList, disabled, href, title, type_)
import Html.Events exposing (onCheck, onClick)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Ui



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


type alias Payload =
    { flowStages : List String
    , cards : List Card
    , columns : List Column
    }


{-| What the address bar holds: the card filter and the finished-projects toggle. -}
type alias Query =
    { card : Maybe String
    , hideFinished : Bool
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
    ( Loading query, fetch query.card )


{-| Parse `?card=<uuid>&finished=show` out of the raw querystring flag; an empty
card means no filter, as it does on the server. Finished projects are hidden
unless the flag asks to show them. -}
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
                                Just ( key, value )

                            _ ->
                                Nothing
                    )

        param key =
            params |> List.filter (\( k, _ ) -> k == key) |> List.head |> Maybe.map Tuple.second
    in
    { card = param "card" |> Maybe.andThen nonEmpty
    , hideFinished = param "finished" /= Just "show"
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
    | SetHideFinished Bool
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
            , Cmd.batch [ pushQuery (queryFor next), fetch next.card ]
            )

        ( SetHideFinished hide, Loaded state ) ->
            let
                query =
                    state.query

                next =
                    { query | hideFinished = hide }
            in
            ( Loaded { state | query = next }, pushQuery (queryFor next) )

        ( Advance uuid stage, Loaded state ) ->
            ( Loaded { state | busyId = Just uuid, banner = Nothing }
            , Api.setFlowStage Advanced uuid stage
            )

        ( Advanced (Ok ()), Loaded state ) ->
            ( model, fetch state.query.card )

        ( Advanced (Err err), Loaded state ) ->
            ( withBanner state (Api.httpErrorLabel err), Cmd.none )

        _ ->
            ( model, Cmd.none )


withBanner : State -> String -> Model
withBanner state message =
    Loaded { state | busyId = Nothing, banner = Just (Ui.warn message) }


queryFor : Query -> String
queryFor query =
    encodeQuery (cardParam query.card ++ finishedParam query.hideFinished)


cardParam : Maybe String -> List String
cardParam card =
    case card of
        Just uuid ->
            [ "card=" ++ uuid ]

        Nothing ->
            []


finishedParam : Bool -> List String
finishedParam hide =
    if hide then
        []

    else
        [ "finished=show" ]


encodeQuery : List String -> String
encodeQuery params =
    if List.isEmpty params then
        ""

    else
        "?" ++ String.join "&" params



-- HTTP


fetch : Maybe String -> Cmd Msg
fetch card =
    Api.getTasks GotBoard payloadDecoder ("/api/v1/flow" ++ encodeQuery (cardParam card))


payloadDecoder : D.Decoder Payload
payloadDecoder =
    D.succeed Payload
        |> required "flowStages" (D.list D.string)
        |> required "cards" (D.list cardDecoder)
        |> required "columns" (D.list columnDecoder)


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
            let
                columns =
                    shownColumns state
            in
            div [ class "stack" ]
                [ toolbarView state columns
                , case state.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        Ui.hiddenBannerView
                , div [ class "flow-board js-flow-board" ]
                    (List.map (columnView state) columns)
                ]


{-| The columns as the toggle leaves them. `Nothing` matches `Nothing`, so the
project-less tiles stand or fall together. -}
shownColumns : State -> List Column
shownColumns state =
    if state.query.hideFinished then
        let
            liveProjects =
                state.payload.columns
                    |> List.concatMap .tickets
                    |> List.filter (not << isClosed)
                    |> List.map (.task >> .project)
        in
        List.map
            (\column -> { column | tickets = List.filter (\t -> List.member t.task.project liveProjects) column.tickets })
            state.payload.columns

    else
        state.payload.columns


isClosed : Ticket -> Bool
isClosed ticket =
    ticket.task.doneISO /= Nothing


toolbarView : State -> List Column -> Html Msg
toolbarView state columns =
    div [ class "toolbar" ]
        [ Catalog.selectControl "card"
            SetCard
            (( "", "All cards" ) :: List.map cardOption state.payload.cards)
            (selectedCard state)
        , hideFinishedToggle state.query.hideFinished
        , span [ class "text-caption text-fg-2 js-flow-total" ]
            [ text (ticketCountLabel (List.sum (List.map (List.length << .tickets) columns))) ]
        ]


hideFinishedToggle : Bool -> Html Msg
hideFinishedToggle hide =
    Html.label [ class "inline-flex items-center gap-2 text-caption text-em cursor-pointer" ]
        [ Html.input
            [ type_ "checkbox"
            , class "accent-accent js-flow-hide-finished"
            , checked hide
            , onCheck SetHideFinished
            ]
            []
        , text "Hide finished projects"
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
