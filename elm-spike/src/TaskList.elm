module TaskList exposing
    ( Model, init, setTasks, setFailed
    , Msg(..), OutMsg(..), update
    , Config, RowAction(..), view
    , PageConfig, program
    )

{-| The shared list-page skeleton extracted from Tickler/Today/Someday/
Waiting/Ready: the `Loading | Loaded {tasks, busyId, banner} | Failed` model,
the busy-disable action button row, the inline "waiting on whom?" row widget,
and the fetch-again-after-write loop.

This module deliberately does NOT own the network fetch — the five pages
fetch from different endpoints/shapes (Ready has query-string filters,
Today's endpoint returns a combined `{inboxCount, ready, overdue}` payload
covering two lists). Instead the host page fetches and feeds the result in
via `SetTasks` / `SetFailed` (see `toListMsg` in the page modules), and
`update` reports an `OutMsg` telling the host whether to refetch after a
row-action write.

A page embeds this by keeping a `TaskList.Model` in its own model, mapping
its `Msg` through `Html.map` / `Cmd.map`, and supplying a `Config` describing
what differs: the row layout, the meta/notes line, and the action buttons
for that page's ROW_ACTIONS preset. Anything that exists on only one page
(Ready's edit modal, Today's count tiles/section grouping) stays out of this
module and lives in that page instead.
-}

import Api exposing (Task)
import Browser
import Html exposing (Html, article, div, form, header, input, p, section, span, text)
import Html.Attributes exposing (class, hidden, placeholder, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Encode as E
import Ui



-- MODEL


{-| Which row currently has the inline "waiting on" prompt open. -}
type WaitingUi
    = NoWaitingUi
    | WaitingOpen String String


type alias State =
    { tasks : List Task
    , waitingUi : WaitingUi
    , busyId : Maybe String
    , banner : Maybe Ui.Banner
    }


type Model
    = Loading
    | Failed String
    | Loaded State


init : Model
init =
    Loading


setTasks : List Task -> Model
setTasks tasks =
    Loaded { tasks = tasks, waitingUi = NoWaitingUi, busyId = Nothing, banner = Nothing }


setFailed : String -> Model
setFailed message =
    Failed message



-- CONFIG


{-| A row's action button. `RunAction`-carrying variants hit the API and
follow the standard busy/reload/error loop; `ToggleWaitingRow` only flips the
local inline-input widget; `ExtraAction` is an escape hatch for a host-owned
behavior (Ready's Edit button) — TaskList never interprets it, it just fires
`Extra task` for the host to intercept before delegating to `update`.
-}
type RowAction
    = MoveAction { label : String, danger : Bool, status : String }
    | ToggleWaitingRow { label : String }
    | CompleteAction { label : String, danger : Bool }
    | DropAction { label : String }
    | PatchAction { label : String, danger : Bool, body : E.Value }
    | ExtraAction { label : String, danger : Bool }


type alias Config =
    { loadingView : Html Msg
    , emptyMessage : String
    , compactRow : Bool

    -- header right-hand text; ignored when compactRow is True
    , rightLabel : Task -> String

    -- extra meta chips appended after the shared context/energy/time/waiting/defer set
    , extraMeta : Task -> List (Html Msg)

    -- optional notes / "Waiting on: X" line rendered under the meta row
    , notesText : Task -> Maybe String

    -- Ready's Complete/Edit/Drop row, rendered in its own "actions" div above
    -- the move-actions row; empty for pages that don't have one
    , primaryActions : Task -> List RowAction

    -- the shared "row-actions inline-actions" row (→Next/→Waiting/…)
    , moveActions : Task -> List RowAction

    -- value to prefill the inline waiting-on input with when opened
    -- (Waiting prefills the task's current waitingOn; other pages start blank)
    , waitingPrefill : Task -> String
    }



-- UPDATE


type Msg
    = SetTasks (List Task)
    | SetFailed String
    | RunAction Task RowAction
    | ToggleWaiting String
    | SetWaitingValue String
    | SubmitWaiting String
    | CancelWaiting
    | Wrote (Result Http.Error ())
    | Extra Task


{-| Signals the host page should refetch its data (a write completed). Kept
deliberately to this one case — TaskList has no other reason to talk back. -}
type OutMsg
    = None
    | Reload


update : Config -> Msg -> Model -> ( Model, Cmd Msg, OutMsg )
update config msg model =
    case msg of
        SetTasks tasks ->
            ( setTasks tasks, Cmd.none, None )

        SetFailed message ->
            ( Failed message, Cmd.none, None )

        _ ->
            case model of
                Loaded state ->
                    updateLoaded config msg state

                _ ->
                    ( model, Cmd.none, None )


updateLoaded : Config -> Msg -> State -> ( Model, Cmd Msg, OutMsg )
updateLoaded config msg state =
    case msg of
        RunAction task action ->
            ( Loaded { state | busyId = Just task.id }, runAction task action, None )

        ToggleWaiting tid ->
            case state.waitingUi of
                WaitingOpen openId _ ->
                    if openId == tid then
                        ( Loaded { state | waitingUi = NoWaitingUi }, Cmd.none, None )

                    else
                        ( Loaded { state | waitingUi = WaitingOpen tid (waitingPrefillFor config tid state.tasks) }, Cmd.none, None )

                NoWaitingUi ->
                    ( Loaded { state | waitingUi = WaitingOpen tid (waitingPrefillFor config tid state.tasks) }, Cmd.none, None )

        SetWaitingValue v ->
            case state.waitingUi of
                WaitingOpen tid _ ->
                    ( Loaded { state | waitingUi = WaitingOpen tid v }, Cmd.none, None )

                NoWaitingUi ->
                    ( Loaded state, Cmd.none, None )

        CancelWaiting ->
            ( Loaded { state | waitingUi = NoWaitingUi }, Cmd.none, None )

        SubmitWaiting tid ->
            case state.waitingUi of
                WaitingOpen openId who ->
                    if openId == tid && String.trim who /= "" then
                        ( Loaded { state | busyId = Just tid, waitingUi = NoWaitingUi }
                        , Api.patchTask Wrote
                            tid
                            (E.object
                                [ ( "status", E.string "waiting" )
                                , ( "waitingOn", E.string (String.trim who) )
                                ]
                            )
                        , None
                        )

                    else
                        ( Loaded state, Cmd.none, None )

                NoWaitingUi ->
                    ( Loaded state, Cmd.none, None )

        Wrote (Ok ()) ->
            ( Loaded state, Cmd.none, Reload )

        Wrote (Err err) ->
            ( Loaded { state | busyId = Nothing, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none, None )

        Extra _ ->
            ( Loaded state, Cmd.none, None )

        SetTasks _ ->
            ( Loaded state, Cmd.none, None )

        SetFailed _ ->
            ( Loaded state, Cmd.none, None )


waitingPrefillFor : Config -> String -> List Task -> String
waitingPrefillFor config tid tasks =
    tasks
        |> List.filter (\t -> t.id == tid)
        |> List.head
        |> Maybe.map config.waitingPrefill
        |> Maybe.withDefault ""


runAction : Task -> RowAction -> Cmd Msg
runAction task action =
    case action of
        MoveAction { status } ->
            Api.patchTask Wrote task.id (E.object [ ( "status", E.string status ) ])

        CompleteAction _ ->
            Api.completeTask Wrote task.id

        DropAction _ ->
            Api.dropTask Wrote task.id

        PatchAction { body } ->
            Api.patchTask Wrote task.id body

        ToggleWaitingRow _ ->
            Cmd.none

        ExtraAction _ ->
            Cmd.none



-- VIEW


view : Config -> Model -> Html Msg
view config model =
    case model of
        Loading ->
            config.loadingView

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ case state.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        text ""
                , section [ class "list" ] (List.map (viewTask config state.waitingUi state.busyId) state.tasks)
                , Ui.emptyState (List.isEmpty state.tasks) config.emptyMessage
                ]


viewTask : Config -> WaitingUi -> Maybe String -> Task -> Html Msg
viewTask config waitingUi busyId task =
    let
        busy =
            busyId == Just task.id
    in
    if config.compactRow then
        article [ class "stack-tight" ]
            ([ div [ class "text-h3 font-semibold text-strong" ] [ text task.title ]
             , viewMeta config task
             ]
                ++ viewNotes config task
                ++ viewPrimaryActions config busy task
                ++ [ viewMoveActions config busy task
                   , viewWaitingUi waitingUi task
                   ]
            )

    else
        article [ class "comment" ]
            [ header []
                [ span [ class "who" ] [ text task.title ]
                , span [ class "text-fg-2" ] [ text (config.rightLabel task) ]
                ]
            , div [ class "body stack-tight" ]
                ([ viewMeta config task ]
                    ++ viewNotes config task
                    ++ viewPrimaryActions config busy task
                    ++ [ viewMoveActions config busy task
                       , viewWaitingUi waitingUi task
                       ]
                )
            ]


viewMeta : Config -> Task -> Html Msg
viewMeta config task =
    div [ class "task-meta" ] (List.map Ui.metaTag (Ui.metaFragments task) ++ config.extraMeta task)


viewNotes : Config -> Task -> List (Html Msg)
viewNotes config task =
    case config.notesText task of
        Just notes ->
            [ p [ class "task-notes" ] [ text notes ] ]

        Nothing ->
            []


viewPrimaryActions : Config -> Bool -> Task -> List (Html Msg)
viewPrimaryActions config busy task =
    case config.primaryActions task of
        [] ->
            []

        actions ->
            [ div [ class "actions" ] (List.map (viewRowAction busy task) actions) ]


viewMoveActions : Config -> Bool -> Task -> Html Msg
viewMoveActions config busy task =
    div [ class "row-actions inline-actions" ] (List.map (viewRowAction busy task) (config.moveActions task))


viewRowAction : Bool -> Task -> RowAction -> Html Msg
viewRowAction busy task action =
    case action of
        MoveAction { label, danger } ->
            Ui.actionButton busy label danger (RunAction task action)

        ToggleWaitingRow { label } ->
            Ui.actionButton busy label False (ToggleWaiting task.id)

        CompleteAction { label, danger } ->
            Ui.actionButton busy label danger (RunAction task action)

        DropAction { label } ->
            Ui.actionButton busy label True (RunAction task action)

        PatchAction { label, danger } ->
            Ui.actionButton busy label danger (RunAction task action)

        ExtraAction { label, danger } ->
            Ui.actionButton busy label danger (Extra task)


viewWaitingUi : WaitingUi -> Task -> Html Msg
viewWaitingUi waitingUi task =
    case waitingUi of
        WaitingOpen tid who ->
            if tid == task.id then
                form [ class "toolbar", onSubmit (SubmitWaiting task.id) ]
                    [ input
                        [ class "input"
                        , type_ "text"
                        , placeholder "Waiting on whom?"
                        , value who
                        , onInput SetWaitingValue
                        ]
                        []
                    , Html.button [ class "btn", type_ "submit" ] [ text "Set" ]
                    , Html.button [ class "btn ghost", type_ "button", onClick CancelWaiting ] [ text "Cancel" ]
                    ]

            else
                text ""

        NoWaitingUi ->
            text ""



-- PROGRAM (factory for the simple list pages: fetch a bare task list from
-- one endpoint, feed it through this module's own init/update/view — no
-- page-specific model, msg, or Browser.element wiring needed)


{-| Everything a "simple" list page (Tickler/Someday/Waiting) needs beyond
`Config`: where to fetch its tasks from. The response is always a bare
`List Task` — pages whose payload is shaped differently (Today's combined
`{inboxCount, ready, overdue}`) keep their own program instead of using this. -}
type alias PageConfig =
    { endpoint : String
    , config : Config
    }


fetchTasks : String -> Cmd Msg
fetchTasks endpoint =
    Api.getTasks toListMsg (D.list Api.taskDecoder) endpoint


toListMsg : Result Http.Error (List Task) -> Msg
toListMsg result =
    case result of
        Ok tasks ->
            SetTasks tasks

        Err err ->
            SetFailed (Api.httpErrorLabel err)


program : PageConfig -> Program () Model Msg
program pageConfig =
    Browser.element
        { init = \_ -> ( init, fetchTasks pageConfig.endpoint )
        , update = programUpdate pageConfig
        , view = view pageConfig.config
        , subscriptions = \_ -> Sub.none
        }


programUpdate : PageConfig -> Msg -> Model -> ( Model, Cmd Msg )
programUpdate pageConfig msg model =
    let
        ( newModel, cmd, out ) =
            update pageConfig.config msg model

        reloadCmd =
            case out of
                Reload ->
                    fetchTasks pageConfig.endpoint

                None ->
                    Cmd.none
    in
    ( newModel, Cmd.batch [ cmd, reloadCmd ] )
