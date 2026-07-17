module Someday exposing (main)

{-| Elm spike: port of app/views/someday.js.

Embeds `TaskList` (extracted in E2.5): a flat list of tasks parked in
someday/maybe, each row showing title, age (`Ui.ageLabel`), meta tags,
optional notes, and the ROW_ACTIONS.full preset (→ Next / → Waiting /
→ Someday / Done / Drop, skipping whichever move matches the row's current
status — always "someday" here, so only →Next/→Waiting/Done/Drop actually
render). This page owns only the fetch and the age-label/notes
customization; busy row-disable, the inline "waiting on whom?" widget,
error banner, empty state, and reload-after-action all live in TaskList.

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
    ( TaskList.init, fetchSomeday )



-- UPDATE


update : TaskList.Msg -> Model -> ( Model, Cmd TaskList.Msg )
update msg model =
    let
        ( newModel, cmd, out ) =
            TaskList.update config msg model

        reloadCmd =
            case out of
                TaskList.Reload ->
                    fetchSomeday

                TaskList.None ->
                    Cmd.none
    in
    ( newModel, Cmd.batch [ cmd, reloadCmd ] )



-- HTTP


fetchSomeday : Cmd TaskList.Msg
fetchSomeday =
    Api.getTasks toListMsg (D.list Api.taskDecoder) "/api/v1/tasks/someday"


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
    , notesText = \task -> task.notes
    , primaryActions = \_ -> []
    , moveActions = moveActions
    , waitingPrefill = \_ -> ""
    }


emptyMessage : String
emptyMessage =
    "Nothing is parked in someday/maybe."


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
