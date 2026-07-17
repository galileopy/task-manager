module Tickler exposing (main)

{-| Elm spike: port of app/views/tickler.js.

Embeds `TaskList` (extracted in E2.5): Row actions = the ROW_ACTIONS.tickler
preset (Activate now / Done / Drop). This page owns only the fetch (its
endpoint returns a bare list, unlike Today's combined payload) and the
tickler-specific right-hand "Returns <date>" label; everything else (busy
row-disable, error banner, empty state, reload-after-action) lives in
TaskList.

Shared with the other list pages via Api.elm (Task type/decoder/HTTP
helpers), Ui.elm (meta tags, banner, empty state), Dates.elm (date
formatting) and now TaskList.elm (the list skeleton itself).
-}

import Api exposing (Task)
import Browser
import Dates
import Html exposing (Html)
import Http
import Json.Decode as D
import Json.Encode as E
import TaskList
import Ui



-- MODEL


type alias Model =
    TaskList.Model


init : () -> ( Model, Cmd TaskList.Msg )
init _ =
    ( TaskList.init, fetchTasks )



-- UPDATE


update : TaskList.Msg -> Model -> ( Model, Cmd TaskList.Msg )
update msg model =
    let
        ( newModel, cmd, out ) =
            TaskList.update config msg model

        reloadCmd =
            case out of
                TaskList.Reload ->
                    fetchTasks

                TaskList.None ->
                    Cmd.none
    in
    ( newModel, Cmd.batch [ cmd, reloadCmd ] )



-- API


fetchTasks : Cmd TaskList.Msg
fetchTasks =
    Api.getTasks toListMsg (D.list Api.taskDecoder) "/api/v1/tasks/tickler"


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
