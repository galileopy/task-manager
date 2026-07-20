module Today exposing (main)

{-| Elm spike: port of app/views/today.js.

Three count tiles (inbox/ready/overdue), then two panels ("Ready in the
default context", "Overdue") each embedding a `TaskList` (extracted in
E2.5) instance sharing the ROW_ACTIONS.full preset (→ Next / → Waiting /
→ Someday / Done / Drop, skipping whichever move matches the row's current
status). Overdue rows additionally show an age pill when the API sends
`ageDays` (ready rows never do — see `today.js`'s
`if (task.ageDays !== undefined)`), expressed here via TaskList's
`extraMeta` config hook, shared by both panels' config since it is a no-op
when `ageDays` is absent.

This page owns the combined `{inboxCount, ready, overdue}` fetch (TaskList
does not — its endpoint doesn't return a bare task list) and the two-panel
layout/count tiles; each panel forwards writes into its own TaskList
instance and refetches the whole page (both panels + counts) afterwards,
same as the pre-extraction version did.
-}

import Api exposing (Task)
import Browser
import Html exposing (Html, article, div, header, section, span, strong, text)
import Html.Attributes exposing (class)
import Http
import Json.Decode as D
import TaskList
import Ui



-- CONSTANTS (mirror shared/vocab.js STATUS)


statusNext : String
statusNext =
    "next"


statusWaiting : String
statusWaiting =
    "waiting"


statusSomeday : String
statusSomeday =
    "someday"



-- MODEL


type alias TodayData =
    { inboxCount : Int
    , ready : List Task
    , overdue : List Task
    }


type alias State =
    { inboxCount : Int
    , readyCount : Int
    , overdueCount : Int
    , ready : TaskList.Model
    , overdue : TaskList.Model
    }


type Model
    = Loading
    | Failed String
    | Loaded State


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, fetchToday )



-- UPDATE


type Msg
    = GotToday (Result Http.Error TodayData)
    | ReadyMsg TaskList.Msg
    | OverdueMsg TaskList.Msg


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case msg of
        GotToday (Ok data) ->
            ( Loaded
                { inboxCount = data.inboxCount
                , readyCount = List.length data.ready
                , overdueCount = List.length data.overdue
                , ready = TaskList.setTasks data.ready
                , overdue = TaskList.setTasks data.overdue
                }
            , Cmd.none
            )

        GotToday (Err err) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ReadyMsg sub ->
            case model of
                Loaded state ->
                    let
                        ( newList, cmd, out ) =
                            TaskList.update readyConfig sub state.ready
                    in
                    ( Loaded { state | ready = newList }, Cmd.batch [ Cmd.map ReadyMsg cmd, reloadCmd out ] )

                _ ->
                    ( model, Cmd.none )

        OverdueMsg sub ->
            case model of
                Loaded state ->
                    let
                        ( newList, cmd, out ) =
                            TaskList.update overdueConfig sub state.overdue
                    in
                    ( Loaded { state | overdue = newList }, Cmd.batch [ Cmd.map OverdueMsg cmd, reloadCmd out ] )

                _ ->
                    ( model, Cmd.none )


reloadCmd : TaskList.OutMsg -> Cmd Msg
reloadCmd out =
    case out of
        TaskList.Reload ->
            fetchToday

        TaskList.None ->
            Cmd.none



-- HTTP


fetchToday : Cmd Msg
fetchToday =
    Http.get { url = "/api/v1/tasks/today", expect = Http.expectJson GotToday todayDecoder }


todayDecoder : D.Decoder TodayData
todayDecoder =
    D.map3 TodayData
        (D.field "inboxCount" D.int)
        (D.field "ready" (D.list Api.taskDecoder))
        (D.field "overdue" (D.list Api.taskDecoder))



-- CONFIG


moveActions : Task -> List TaskList.RowAction
moveActions task =
    List.filterMap identity
        [ if task.status /= statusNext then
            Just (TaskList.MoveAction { label = "→ Next", danger = False, status = statusNext })

          else
            Nothing
        , if task.status /= statusWaiting then
            Just (TaskList.ToggleWaitingRow { label = "→ Waiting" })

          else
            Nothing
        , if task.status /= statusSomeday then
            Just (TaskList.MoveAction { label = "→ Someday", danger = False, status = statusSomeday })

          else
            Nothing
        , Just (TaskList.CompleteAction { label = "Done", danger = False })
        , Just (TaskList.DropAction { label = "Drop" })
        ]


{-| Shared by both panels: a no-op unless the API sent `ageDays` (only
overdue rows do). -}
ageMeta : Task -> List (Html TaskList.Msg)
ageMeta task =
    case task.ageDays of
        Just days ->
            [ span [ class "pill warning" ] [ text (String.fromInt days ++ "d") ] ]

        Nothing ->
            []


baseConfig : String -> TaskList.Config
baseConfig emptyMessage =
    { loadingView = text ""
    , emptyMessage = emptyMessage
    , compactRow = True
    , rightLabel = \_ -> ""
    , extraMeta = ageMeta
    , notesText = \_ -> Nothing
    , primaryActions = \_ -> []
    , moveActions = moveActions
    , waitingPrefill = \_ -> ""
    }


readyConfig : TaskList.Config
readyConfig =
    baseConfig "Nothing to show here."


overdueConfig : TaskList.Config
overdueConfig =
    baseConfig "Nothing to show here."



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading ->
            div [ class "toolbar" ] [ strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ viewCounts state
                , section [ class "stack" ]
                    [ viewPanel "Ready in the default context" ReadyMsg readyConfig state.ready
                    , viewPanel "Overdue" OverdueMsg overdueConfig state.overdue
                    ]
                ]


viewCounts : State -> Html Msg
viewCounts state =
    section [ class "grid gap-4 grid-cols-[repeat(auto-fit,minmax(180px,1fr))]" ]
        [ countTile "Inbox" state.inboxCount
        , countTile "Ready" state.readyCount
        , countTile "Overdue" state.overdueCount
        ]


countTile : String -> Int -> Html Msg
countTile label count =
    article [ class "p-5 border border-rule rounded-2 bg-bg" ]
        [ Html.p [ class "text-muted text-label font-semibold tracking-label leading-label mb-2 uppercase" ] [ text label ]
        , strong [ class "block mt-2 text-strong text-title leading-heading" ] [ text (String.fromInt count) ]
        ]


viewPanel : String -> (TaskList.Msg -> Msg) -> TaskList.Config -> TaskList.Model -> Html Msg
viewPanel title toMsg cfg model =
    div [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text title ] ]
        , div [ class "body list" ] [ Html.map toMsg (TaskList.view cfg model) ]
        ]


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
