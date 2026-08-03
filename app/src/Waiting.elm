module Waiting exposing (main)

{-| Elm spike: port of app/views/waiting.js.

Uses `TaskList.program` (extracted in G2): a flat list of tasks blocked
elsewhere, each row showing title, age (`Ui.ageLabel`), meta tags, a
"Waiting on: <who>" line, and the ROW_ACTIONS.full preset (→ Next /
Edit blocker / → Someday / Done / Drop, skipping whichever *move* matches
the row's current status — always "waiting" here, so → Waiting never
renders as an entry action). This page owns only the endpoint and its own
customization: the "Waiting on: X" line, and the inline "waiting on whom?"
widget relabelled "Edit blocker" and prefilled with the task's *current*
waitingOn (Someday/Today open that widget blank as an entry action instead
— see TaskList's `waitingPrefill` config field).
Fetch/init/update/reload/Browser.element wiring all live in
TaskList.program.

Leaving the bucket is `→ Next` / `→ Someday`: the server clears `waitingon`
whenever the `waiting` tag comes off (TaskService.modify), so those moves
already *are* "no longer blocked" and no separate clear action is needed.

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
        , -- Every row on this page is already waiting, so the widget's job here
          -- is to *edit* the blocker rather than to enter the bucket — the one
          -- place `waitingPrefill` (the task's current waitingOn) matters. The
          -- exit from waiting is `→ Next` / `→ Someday`, which the server pairs
          -- with clearing `waitingon`, so there is no separate "clear" action.
          -- Always rendered, hence `Just`: unlike the moves below it, this action
          -- is never the one that matches the row's own status.
          Just
            (TaskList.ToggleWaitingRow
                { label =
                    if task.status == statusWaiting then
                        "Edit blocker"

                    else
                        "→ Waiting"
                }
            )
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
    TaskList.program { endpoint = "/api/v1/tasks/waiting", config = config }
