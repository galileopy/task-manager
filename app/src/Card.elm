-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Card exposing (main)

{-| The Card page: one reference card and the chain of tasks that point at it.

The card's title, project and annotations sit on top — the annotations are its
links, paths and resume commands, so each one reads as its own paragraph — then
the chain's progress ("12 / 35 done") and the child tasks, grouped by flow
stage: an "Unstaged" section first, then one per stage in flow order, each only
when it has rows. Every section is its own shared `CatalogTable`.

Rows come from `GET /api/v1/card/:id`, already decorated and already in chain
order (`[n/N]` prefix first, then creation), with the ordered stage list beside
them. So each section is handed its rows as they arrive: no filter toolbar and
no client sort, either of which would re-order the chain out from under its own
numbering. A completed child stays on the chain as done — it is the progress
line's numerator.

Each open row's menu carries "Advance to <stage>", the page's own menu item
(the table's `extraMenuItems`, which no other page sets for this): it posts the
next stage and the server re-files the task into the bucket that stage implies.
The last stage completes the task, so an advanced row comes back done, under its
last section.

Adaptation (mirrors ProjectDetail's `?project=`): `?id=<uuid>` is read from the
querystring and passed in as a flag by the host page.
-}

import Api
import Browser
import Catalog
import CatalogTable
import Html exposing (Html, div, h1, h2, header, p, section, span, text)
import Html.Attributes exposing (attribute, class)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Ui



-- MODEL


type alias Progress =
    { done : Int, total : Int }


{-| A chain step and its flow stage — the one field the page reads that the
shared row shape does not carry.
-}
type alias Row =
    { task : Catalog.Task
    , flowStage : Maybe String
    }


type alias Payload =
    { card : Catalog.Task
    , progress : Progress
    , flowStages : List String
    , rows : List Row
    }


type alias State =
    { cardId : String
    , payload : Payload
    , table : CatalogTable.Model
    }


type Model
    = MissingCardId
    | Loading String
    | Failed String
    | Loaded State


type alias Flags =
    { search : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    case cardIdFrom flags.search of
        Just cardId ->
            ( Loading cardId, fetch cardId )

        Nothing ->
            ( MissingCardId, Cmd.none )


{-| Parse `?id=<uuid>` out of the raw querystring flag. -}
cardIdFrom : String -> Maybe String
cardIdFrom search =
    search
        |> String.dropLeft 1
        |> String.split "&"
        |> List.filterMap
            (\pair ->
                case String.split "=" pair of
                    [ "id", value ] ->
                        Just value

                    _ ->
                        Nothing
            )
        |> List.head



-- UPDATE


type Msg
    = GotCard (Result Http.Error Payload)
    | TableMsg CatalogTable.Msg
    | Advanced (Result Http.Error ())


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotCard (Ok payload), Loading cardId ) ->
            ( Loaded { cardId = cardId, payload = payload, table = CatalogTable.init }, Cmd.none )

        ( GotCard (Err err), Loading _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( GotCard (Ok payload), Loaded state ) ->
            ( Loaded { state | payload = payload, table = CatalogTable.settle state.table }, Cmd.none )

        ( GotCard (Err err), Loaded state ) ->
            ( Loaded { state | table = withBanner state.table (Api.httpErrorLabel err) }, Cmd.none )

        ( TableMsg sub, Loaded state ) ->
            let
                ( table, cmd, out ) =
                    CatalogTable.update sub state.table
            in
            case out of
                CatalogTable.Extra stage uuid ->
                    -- Our only extra item is "Advance"; its action is the stage.
                    ( Loaded { state | table = { table | busyId = Just uuid } }
                    , Cmd.batch [ Cmd.map TableMsg cmd, Api.setFlowStage Advanced uuid stage ]
                    )

                CatalogTable.Reload ->
                    ( Loaded { state | table = table }, Cmd.batch [ Cmd.map TableMsg cmd, fetch state.cardId ] )

                CatalogTable.None ->
                    ( Loaded { state | table = table }, Cmd.map TableMsg cmd )

        ( Advanced (Ok ()), Loaded state ) ->
            ( model, fetch state.cardId )

        ( Advanced (Err err), Loaded state ) ->
            ( Loaded { state | table = withBanner state.table (Api.httpErrorLabel err) }, Cmd.none )

        _ ->
            ( model, Cmd.none )


withBanner : CatalogTable.Model -> String -> CatalogTable.Model
withBanner table message =
    { table | busyId = Nothing, banner = Just (Ui.warn message) }



-- HTTP


fetch : String -> Cmd Msg
fetch cardId =
    Api.getTasks GotCard payloadDecoder ("/api/v1/card/" ++ cardId)


payloadDecoder : D.Decoder Payload
payloadDecoder =
    D.succeed Payload
        |> required "card" Catalog.taskDecoder
        |> required "progress" progressDecoder
        |> required "flowStages" (D.list D.string)
        |> required "tasks" (D.list rowDecoder)


rowDecoder : D.Decoder Row
rowDecoder =
    D.map2 Row
        Catalog.taskDecoder
        (D.field "flowStage" (D.nullable D.string))


progressDecoder : D.Decoder Progress
progressDecoder =
    D.map2 Progress
        (D.field "done" D.int)
        (D.field "total" D.int)



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        MissingCardId ->
            Ui.bannerView (Ui.warn "Missing card id.")

        Loading _ ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ h1 [ class "js-card-title" ] [ text state.payload.card.desc ]
                , viewCardPanel state.payload.card
                , case state.table.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        Ui.hiddenBannerView
                , viewChainPanel state
                ]


viewCardPanel : Catalog.Task -> Html Msg
viewCardPanel card =
    section [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text (Maybe.withDefault Catalog.noProjectLabel card.project) ] ]
        , div [ class "body stack-tight js-card-annotations" ]
            (if List.isEmpty card.annotations then
                [ p [ class "text-fg-2" ] [ text "This card has no annotations yet." ] ]

             else
                -- Server-rendered fragments (mdInline): a URL is already a link.
                List.map (\a -> p [ class "body-note" ] [ Catalog.rawHtml a ]) card.annotations
            )
        ]


viewChainPanel : State -> Html Msg
viewChainPanel state =
    section [ class "panel" ]
        [ header []
            [ span [ class "who" ] [ text "Tasks" ]
            , span [ class "js-card-progress text-fg-2" ] [ text (progressLabel state.payload.progress) ]
            ]
        , div [ class "body stack" ]
            (if List.isEmpty state.payload.rows then
                [ div [ class "tab-empty" ] [ text "No tasks point at this card yet." ] ]

             else
                List.map (viewSection state) (sections state.payload)
            )
        ]



-- FLOW SECTIONS


{-| One stage's slice of the chain; `stage` is `Nothing` for the unstaged rows. -}
type alias Section =
    { stage : Maybe String
    , tasks : List Catalog.Task
    }


{-| Unstaged first, then the stages in flow order — each only when it has rows.
Filtering keeps the chain order within a section.
-}
sections : Payload -> List Section
sections payload =
    (Nothing :: List.map Just payload.flowStages)
        |> List.map
            (\stage ->
                { stage = stage
                , tasks = List.filter (\r -> r.flowStage == stage) payload.rows |> List.map .task
                }
            )
        |> List.filter (not << List.isEmpty << .tasks)


viewSection : State -> Section -> Html Msg
viewSection state sec =
    div [ class "stack-tight js-flow-section", attribute "data-stage" (stageLabel sec.stage) ]
        [ h2 [ class "js-flow-stage text-muted text-label font-semibold tracking-label leading-label uppercase" ]
            [ text (stageLabel sec.stage) ]
        , Html.map TableMsg
            (CatalogTable.tableView
                { rowOpts = CatalogTable.defaultRowOpts
                , extraMenuItems = advanceItems (nextStage state.payload.flowStages sec.stage)
                }
                state.table
                sec.tasks
            )
        ]


stageLabel : Maybe String -> String
stageLabel =
    Maybe.withDefault "Unstaged"


{-| The stage an Advance moves a row to: an unstaged row enters the first stage;
the last stage has nowhere to go.
-}
nextStage : List String -> Maybe String -> Maybe String
nextStage stages current =
    case current of
        Nothing ->
            List.head stages

        Just stage ->
            stageAfter stage stages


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


{-| The row menu's "Advance" item for a section. Its action is the target stage,
which `update` receives back as `CatalogTable.Extra stage uuid`.
-}
advanceItems : Maybe String -> Catalog.Task -> List CatalogTable.MenuItem
advanceItems next _ =
    case next of
        Just stage ->
            [ { icon = "arrow-right", cls = "advance-stage", label = "Advance to " ++ stage, action = stage } ]

        Nothing ->
            []


progressLabel : Progress -> String
progressLabel { done, total } =
    String.fromInt done ++ " / " ++ String.fromInt total ++ " done"


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.map TableMsg CatalogTable.subscriptions
        }
