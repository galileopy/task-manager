module Tickler exposing (main)

{-| Elm spike: port of app/views/tickler.js.

Mirrors the static page's markup exactly (same classes — the built
Tailwind app.css styles it). Row actions = the ROW_ACTIONS.tickler preset:
Activate now (PATCH deferUntil:null), Done (POST /complete), Drop (POST /drop).
base.js still runs on the host page for nav/theme/palette; Elm owns only
the task list region.

Shared with Inbox.elm via Api.elm (Task type/decoder/HTTP helpers), Ui.elm
(meta tags, banner, empty state, action-button row), and Dates.elm (date
formatting).
-}

import Api exposing (Task)
import Browser
import Dates
import Html exposing (Html, article, div, header, section, span, text)
import Html.Attributes exposing (class)
import Http
import Json.Decode as D
import Json.Encode as E
import Ui



-- MODEL


type Model
    = Loading
    | Loaded { tasks : List Task, busyId : Maybe String, error : Maybe String }
    | Failed String


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, fetchTasks )



-- UPDATE


type Action
    = Activate
    | Done
    | Drop


type Msg
    = GotTasks (Result Http.Error (List Task))
    | Run Action Task
    | ActionFinished (Result Http.Error ())


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case msg of
        GotTasks (Ok tasks) ->
            ( Loaded { tasks = tasks, busyId = Nothing, error = Nothing }, Cmd.none )

        GotTasks (Err err) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        Run action task ->
            ( markBusy task.id model, runAction action task )

        ActionFinished (Ok ()) ->
            ( model, fetchTasks )

        ActionFinished (Err err) ->
            ( markError (Api.httpErrorLabel err) model, Cmd.none )


markBusy : String -> Model -> Model
markBusy id model =
    case model of
        Loaded state ->
            Loaded { state | busyId = Just id, error = Nothing }

        _ ->
            model


markError : String -> Model -> Model
markError message model =
    case model of
        Loaded state ->
            Loaded { state | busyId = Nothing, error = Just message }

        _ ->
            model



-- API


fetchTasks : Cmd Msg
fetchTasks =
    Api.getTasks GotTasks (D.list Api.taskDecoder) "/api/v1/tasks/tickler"


runAction : Action -> Task -> Cmd Msg
runAction action task =
    case action of
        Done ->
            Api.completeTask ActionFinished task.id

        Drop ->
            Api.dropTask ActionFinished task.id

        Activate ->
            Api.patchTask ActionFinished task.id (E.object [ ( "deferUntil", E.null ) ])



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading ->
            Ui.emptyState True "No tasks are deferred right now."

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded { tasks, busyId, error } ->
            div [ class "stack" ]
                [ case error of
                    Just message ->
                        Ui.bannerView (Ui.warn message)

                    Nothing ->
                        text ""
                , section [ class "list" ] (List.map (viewTask busyId) tasks)
                , Ui.emptyState (List.isEmpty tasks) "No tasks are deferred right now."
                ]


viewTask : Maybe String -> Task -> Html Msg
viewTask busyId task =
    let
        busy =
            busyId == Just task.id
    in
    article [ class "comment" ]
        [ header []
            [ span [ class "who" ] [ text task.title ]
            , span [ class "text-fg-2" ] [ text (deferLabel task.deferUntil) ]
            ]
        , div [ class "body stack-tight" ]
            [ div [ class "task-meta" ] (List.map Ui.metaTag (Ui.metaFragments task))
            , div [ class "row-actions inline-actions" ]
                [ Ui.actionButton busy "Activate now" False (Run Activate task)
                , Ui.actionButton busy "Done" False (Run Done task)
                , Ui.actionButton busy "Drop" True (Run Drop task)
                ]
            ]
        ]


deferLabel : Maybe String -> String
deferLabel deferUntil =
    case deferUntil of
        Just date ->
            "Returns " ++ Dates.format date

        Nothing ->
            "No return date"


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
