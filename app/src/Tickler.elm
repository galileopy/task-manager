module Tickler exposing (main)

{-| Elm spike: port of app/views/tickler.js.

Uses `TaskList.program` (extracted in G2): this page owns only the
tickler-specific config (endpoint, empty message, right-hand "Returns <date>"
label, row actions) — the fetch/init/update/reload/Browser.element wiring
all live in TaskList.program.

Shared with the other list pages via Api.elm (Task type/decoder/HTTP
helpers), Ui.elm (meta tags, banner, empty state), Dates.elm (date
formatting) and TaskList.elm (the list skeleton + program factory).
-}

import Api exposing (Task)
import Dates
import Json.Encode as E
import TaskList
import Ui



-- CONFIG


config : TaskList.Config
config =
    { loadingView = Ui.emptyState True emptyMessage
    , emptyMessage = emptyMessage
    , compactRow = False
    , rightLabel = \task -> deferLabel task.deferUntil
    , extraMeta = \_ -> []
    , notesText = \_ -> Nothing
    , primaryActions = \_ -> []
    , moveActions = rowActions
    , waitingPrefill = \_ -> ""
    }


emptyMessage : String
emptyMessage =
    "No tasks are deferred right now."


rowActions : Task -> List TaskList.RowAction
rowActions _ =
    [ TaskList.PatchAction { label = "Activate now", danger = False, body = E.object [ ( "deferUntil", E.null ) ] }
    , TaskList.CompleteAction { label = "Done", danger = False }
    , TaskList.DropAction { label = "Drop" }
    ]


deferLabel : Maybe String -> String
deferLabel deferUntil =
    case deferUntil of
        Just date ->
            "Returns " ++ Dates.format date

        Nothing ->
            "No return date"



-- MAIN


main : Program () TaskList.Model TaskList.Msg
main =
    TaskList.program { endpoint = "/api/v1/tasks/tickler", config = config }
