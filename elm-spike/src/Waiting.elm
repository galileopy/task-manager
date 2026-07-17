module Waiting exposing (main)

{-| Elm spike: port of app/views/waiting.js.

Embeds `TaskList` (extracted in E2.5): a flat list of tasks blocked
elsewhere, each row showing title, age (`Ui.ageLabel`), meta tags, a
"Waiting on: <who>" line, and the ROW_ACTIONS.full preset (→ Next /
→ Waiting / → Someday / Done / Drop, skipping whichever move matches the
row's current status — always "waiting" here, so only
→Next/→Someday/Done/Drop actually render). This page owns only the fetch
and its own customization: the "Waiting on: X" line and prefilling the
inline "waiting on whom?" widget with the task's *current* waitingOn
(Someday/Today start that widget blank instead — see TaskList's
`waitingPrefill` config field). Busy row-disable, error banner, empty
state, and reload-after-action all live in TaskList.

Shared with the other list pages via Api.elm (Task/decoder/HTTP helpers),
Ui.elm (meta tags, age label) and TaskList.elm (the list skeleton itself).
-}

import Api exposing (Task)
import Browser
import Html exposing (Html)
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


type alias Model =
    TaskList.Model


init : () -> ( Model, Cmd TaskList.Msg )
init _ =
    ( TaskList.init, fetchWaiting )



-- UPDATE


update : TaskList.Msg -> Model -> ( Model, Cmd TaskList.Msg )
update msg model =
    let
        ( newModel, cmd, out ) =
            TaskList.update config msg model

        reloadCmd =
            case out of
                TaskList.Reload ->
                    fetchWaiting

                TaskList.None ->
                    Cmd.none
    in
    ( newModel, Cmd.batch [ cmd, reloadCmd ] )



-- HTTP


fetchWaiting : Cmd TaskList.Msg
fetchWaiting =
    Api.getTasks toListMsg (D.list Api.taskDecoder) "/api/v1/tasks/waiting"


toListMsg : Result Http.Error (List Task) -> TaskList.Msg
toListMsg result =
    case result of
        Ok tasks ->
            TaskList.SetTasks tasks

        Err err ->
            TaskList.SetFailed (Api.httpErrorLabel err)



-- CONFIG


config : TaskList.Config
config =
    { loadingView = Ui.emptyState True emptyMessage
    , emptyMessage = emptyMessage
    , compactRow = False
    , rightLabel = \task -> Ui.ageLabel (Maybe.withDefault 0 task.ageDays)
    , extraMeta = \_ -> []
    , notesText = \task -> Just (waitingOnLabel task)
    , primaryActions = \_ -> []
    , moveActions = moveActions
    , waitingPrefill = \task -> Maybe.withDefault "" task.waitingOn
    }


emptyMessage : String
emptyMessage =
    "Nothing is waiting right now."


waitingOnLabel : Task -> String
waitingOnLabel task =
    case task.waitingOn of
        Just who ->
            "Waiting on: " ++ who

        Nothing ->
            "Waiting on: not specified"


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



-- VIEW


view : Model -> Html TaskList.Msg
view model =
    TaskList.view config model


main : Program () Model TaskList.Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
