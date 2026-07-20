module Someday exposing (main)

{-| Elm spike: port of app/views/someday.js.

Uses `TaskList.program` (extracted in G2): a flat list of tasks parked in
someday/maybe, each row showing title, age (`Ui.ageLabel`), meta tags,
optional notes, and the ROW_ACTIONS.full preset (→ Next / → Waiting /
→ Someday / Done / Drop, skipping whichever move matches the row's current
status — always "someday" here, so only →Next/→Waiting/Done/Drop actually
render). This page owns only the endpoint and the age-label/notes
customization; fetch/init/update/reload/Browser.element wiring all live in
TaskList.program.

Shared with the other list pages via Api.elm (Task/decoder/HTTP helpers),
Ui.elm (meta tags, age label) and TaskList.elm (the list skeleton + program
factory).
-}

import Api exposing (Task)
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



-- MAIN


main : Program () TaskList.Model TaskList.Msg
main =
    TaskList.program { endpoint = "/api/v1/tasks/someday", config = config }
