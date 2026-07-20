module ProjectDetail exposing (main)

{-| Elm spike: port of app/views/project.js.

A single project's settings form (name/outcome/status/review cadence) plus
its linked task list, embedded as a `TaskList` instance (extracted in
E2.5): each row gets TaskList's `primaryActions` (Complete/Edit/Drop,
matching project.js's template buttons) plus `moveActions`
(ROW_ACTIONS.move — →Next/→Waiting/→Someday, skipping whichever matches the
row's current status). The Edit button reuses the same
`ExtraAction`/`Extra` escape hatch and single-modal-form adaptation Ready.elm
established for task-editor.js's window.prompt() sequence.

Unlike the other list pages, this one does **not** fetch its task list from
a dedicated tasks endpoint — `GET /api/v1/projects/:id` already embeds
`tasks` in the payload, so TaskList's model is seeded via `setTasks` and the
"reload after write" path re-fetches the whole project (matching
project.js's own `load()`, which reloads project+contexts+projects
together after any task action or settings save).

Adaptation (mirrors Inbox.elm's flags-in precedent): `?project=<id>` is read
from the querystring and passed in as a flag from the host page instead of
`URLSearchParams(window.location.search)` inside Elm.
-}

import Api exposing (Task)
import Browser
import Html exposing (Html, a, button, div, form, h1, h2, header, input, label, option, section, select, span, text, textarea)
import Html.Attributes as A exposing (class, disabled, for, hidden, href, id, placeholder, selected, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Json.Encode as E
import Task
import TaskList
import Ui



-- MODEL


type alias Project =
    { id : String, name : String }


type alias ProjectContext =
    { label : String, archivedAt : Maybe String }


type alias ProjectDetailPayload =
    { name : String
    , outcome : Maybe String
    , status : String
    , reviewCadenceDays : Int
    , tasks : List Task
    }


type alias SettingsForm =
    { name : String
    , outcome : String
    , status : String
    , reviewCadenceDays : String
    }


type alias Edit =
    { taskId : String
    , title : String
    , notes : String
    , status : String
    , projectId : String
    , context : String
    , energy : String
    , timeEstimateMinutes : String
    , dueAt : String
    , deferUntil : String
    , waitingOn : String
    , priority : String
    , tags : String
    , parentTaskId : String
    , banner : Maybe Ui.Banner
    }


type alias State =
    { projectId : String
    , projectName : String
    , contexts : List ProjectContext
    , projects : List Project
    , settingsForm : SettingsForm
    , list : TaskList.Model
    , modal : Maybe Edit
    , banner : Maybe Ui.Banner
    }


type Model
    = MissingProjectId
    | Loading String
    | Failed String
    | Loaded State


type alias Flags =
    { search : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    case projectIdFrom flags.search of
        Just projectId ->
            ( Loading projectId, loadAll projectId )

        Nothing ->
            ( MissingProjectId, Cmd.none )


{-| Parse `?project=<id>` out of the raw querystring flag. -}
projectIdFrom : String -> Maybe String
projectIdFrom search =
    search
        |> String.dropLeft 1
        |> String.split "&"
        |> List.filterMap
            (\pair ->
                case String.split "=" pair of
                    [ "project", value ] ->
                        Just value

                    _ ->
                        Nothing
            )
        |> List.head



-- UPDATE


type Msg
    = GotAll (Result Http.Error ( ProjectDetailPayload, List ProjectContext, List Project ))
    | GotReload (Result Http.Error ( ProjectDetailPayload, List ProjectContext, List Project ))
    | ListMsg TaskList.Msg
      -- settings form
    | SetName String
    | SetOutcome String
    | SetStatus String
    | SetReviewCadence String
    | SubmitSettings
    | SettingsSaved (Result Http.Error ())
      -- edit modal
    | CloseModal
    | SetEditTitle String
    | SetEditNotes String
    | SetEditStatus String
    | SetEditProject String
    | SetEditContext String
    | SetEditEnergy String
    | SetEditMinutes String
    | SetEditDue String
    | SetEditDefer String
    | SetEditWaitingOn String
    | SetEditPriority String
    | SetEditTags String
    | SetEditParent String
    | SubmitEdit
    | ModalWrote (Result Http.Error ())


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotAll (Ok ( payload, contexts, projects )), Loading projectId ) ->
            ( Loaded
                { projectId = projectId
                , projectName = payload.name
                , contexts = contexts
                , projects = projects
                , settingsForm = toSettingsForm payload
                , list = TaskList.setTasks payload.tasks
                , modal = Nothing
                , banner = Nothing
                }
            , Cmd.none
            )

        ( GotAll (Err err), Loading _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( GotReload (Ok ( payload, contexts, projects )), Loaded state ) ->
            ( Loaded
                { state
                    | projectName = payload.name
                    , contexts = contexts
                    , projects = projects
                    , settingsForm = toSettingsForm payload
                    , list = TaskList.setTasks payload.tasks
                }
            , Cmd.none
            )

        ( GotReload (Err err), Loaded state ) ->
            ( Loaded { state | banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        ( ListMsg (TaskList.Extra task), Loaded state ) ->
            ( Loaded { state | modal = Just (openEditFor task) }, Cmd.none )

        ( ListMsg sub, Loaded state ) ->
            let
                ( newList, cmd, out ) =
                    TaskList.update listConfig sub state.list

                reloadCmd =
                    case out of
                        TaskList.Reload ->
                            reload state.projectId

                        TaskList.None ->
                            Cmd.none
            in
            ( Loaded { state | list = newList }, Cmd.batch [ Cmd.map ListMsg cmd, reloadCmd ] )

        ( _, Loaded state ) ->
            updateLoaded msg state

        _ ->
            ( model, Cmd.none )


updateLoaded : Msg -> State -> ( Model, Cmd Msg )
updateLoaded msg state =
    case msg of
        SetName v ->
            ( Loaded (mapSettingsForm (\f -> { f | name = v }) state), Cmd.none )

        SetOutcome v ->
            ( Loaded (mapSettingsForm (\f -> { f | outcome = v }) state), Cmd.none )

        SetStatus v ->
            ( Loaded (mapSettingsForm (\f -> { f | status = v }) state), Cmd.none )

        SetReviewCadence v ->
            ( Loaded (mapSettingsForm (\f -> { f | reviewCadenceDays = v }) state), Cmd.none )

        SubmitSettings ->
            ( Loaded state, saveSettings state.projectId state.settingsForm )

        SettingsSaved (Ok ()) ->
            ( Loaded { state | banner = Nothing }, reload state.projectId )

        SettingsSaved (Err err) ->
            ( Loaded { state | banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        CloseModal ->
            ( Loaded { state | modal = Nothing }, Cmd.none )

        ModalWrote (Ok ()) ->
            ( Loaded { state | modal = Nothing }, reload state.projectId )

        ModalWrote (Err err) ->
            ( Loaded (setModalBanner state (Ui.warn (Api.httpErrorLabel err))), Cmd.none )

        _ ->
            case state.modal of
                Just edit ->
                    updateModal msg state edit

                Nothing ->
                    ( Loaded state, Cmd.none )


updateModal : Msg -> State -> Edit -> ( Model, Cmd Msg )
updateModal msg state edit =
    let
        set e =
            ( Loaded { state | modal = Just e }, Cmd.none )
    in
    case msg of
        SetEditTitle v ->
            set { edit | title = v }

        SetEditNotes v ->
            set { edit | notes = v }

        SetEditStatus v ->
            set { edit | status = v }

        SetEditProject v ->
            set { edit | projectId = v }

        SetEditContext v ->
            set { edit | context = v }

        SetEditEnergy v ->
            set { edit | energy = v }

        SetEditMinutes v ->
            set { edit | timeEstimateMinutes = v }

        SetEditDue v ->
            set { edit | dueAt = v }

        SetEditDefer v ->
            set { edit | deferUntil = v }

        SetEditWaitingOn v ->
            set { edit | waitingOn = v }

        SetEditPriority v ->
            set { edit | priority = v }

        SetEditTags v ->
            set { edit | tags = v }

        SetEditParent v ->
            set { edit | parentTaskId = v }

        SubmitEdit ->
            ( Loaded state, Api.patchTask ModalWrote edit.taskId (editPayload edit) )

        _ ->
            ( Loaded state, Cmd.none )



-- STATE HELPERS


mapSettingsForm : (SettingsForm -> SettingsForm) -> State -> State
mapSettingsForm f state =
    { state | settingsForm = f state.settingsForm }


setModalBanner : State -> Ui.Banner -> State
setModalBanner state banner =
    case state.modal of
        Just edit ->
            { state | modal = Just { edit | banner = Just banner } }

        Nothing ->
            state


toSettingsForm : ProjectDetailPayload -> SettingsForm
toSettingsForm payload =
    { name = payload.name
    , outcome = Maybe.withDefault "" payload.outcome
    , status = payload.status
    , reviewCadenceDays = String.fromInt payload.reviewCadenceDays
    }


openEditFor : Task -> Edit
openEditFor task =
    { taskId = task.id
    , title = task.title
    , notes = Maybe.withDefault "" task.notes
    , status = task.status
    , projectId = Maybe.withDefault "" task.projectId
    , context = Maybe.withDefault "" task.context
    , energy = Maybe.withDefault "" task.energy
    , timeEstimateMinutes = task.timeEstimateMinutes |> Maybe.map String.fromInt |> Maybe.withDefault ""
    , dueAt = Maybe.withDefault "" task.dueAt
    , deferUntil = Maybe.withDefault "" task.deferUntil
    , waitingOn = Maybe.withDefault "" task.waitingOn
    , priority = Maybe.withDefault "" task.priority
    , tags = String.join ", " task.tags
    , parentTaskId = Maybe.withDefault "" task.parentTaskId
    , banner = Nothing
    }


{-| Mirrors buildPayload() in task-editor.js. -}
editPayload : Edit -> E.Value
editPayload edit =
    let
        nullable v =
            if String.trim v == "" then
                E.null

            else
                E.string (String.trim v)

        minutes =
            case String.toInt edit.timeEstimateMinutes of
                Just n ->
                    E.int n

                Nothing ->
                    E.null

        tagList =
            edit.tags
                |> String.split ","
                |> List.map String.trim
                |> List.filter (\t -> t /= "")
    in
    E.object
        [ ( "title", E.string (nonEmptyOr edit.title edit.title) )
        , ( "notes", nullable edit.notes )
        , ( "status", E.string (nonEmptyOr edit.status edit.status) )
        , ( "projectId", nullable edit.projectId )
        , ( "context", nullable edit.context )
        , ( "energy", nullable edit.energy )
        , ( "timeEstimateMinutes", minutes )
        , ( "dueAt", nullable edit.dueAt )
        , ( "deferUntil", nullable edit.deferUntil )
        , ( "waitingOn", nullable edit.waitingOn )
        , ( "priority", nullable edit.priority )
        , ( "tags", E.list E.string tagList )
        , ( "parentTaskId", nullable edit.parentTaskId )
        ]


nonEmptyOr : String -> String -> String
nonEmptyOr fallback v =
    if String.trim v == "" then
        fallback

    else
        String.trim v



-- HTTP


loadAll : String -> Cmd Msg
loadAll projectId =
    Task.attempt GotAll (bootTask projectId)


reload : String -> Cmd Msg
reload projectId =
    Task.attempt GotReload (bootTask projectId)


bootTask : String -> Task.Task Http.Error ( ProjectDetailPayload, List ProjectContext, List Project )
bootTask projectId =
    Task.map3 (\a b c -> ( a, b, c ))
        (httpGetTask ("/api/v1/projects/" ++ projectId) projectDetailDecoder)
        (httpGetTask "/api/v1/contexts?include_archived=true" (D.list projectContextDecoder))
        (httpGetTask "/api/v1/projects" (D.list projectDecoder))


httpGetTask : String -> D.Decoder a -> Task.Task Http.Error a
httpGetTask url decoder =
    Http.task
        { method = "GET"
        , headers = []
        , url = url
        , body = Http.emptyBody
        , resolver = Http.stringResolver (jsonResolver decoder)
        , timeout = Nothing
        }


jsonResolver : D.Decoder a -> Http.Response String -> Result Http.Error a
jsonResolver decoder response =
    case response of
        Http.GoodStatus_ _ body ->
            case D.decodeString decoder body of
                Ok value ->
                    Ok value

                Err err ->
                    Err (Http.BadBody (D.errorToString err))

        Http.BadStatus_ meta _ ->
            Err (Http.BadStatus meta.statusCode)

        Http.Timeout_ ->
            Err Http.Timeout

        Http.NetworkError_ ->
            Err Http.NetworkError

        Http.BadUrl_ url ->
            Err (Http.BadUrl url)


projectDecoder : D.Decoder Project
projectDecoder =
    D.map2 Project
        (D.field "id" D.string)
        (D.field "name" D.string)


projectContextDecoder : D.Decoder ProjectContext
projectContextDecoder =
    D.map2 ProjectContext
        (D.field "label" D.string)
        (D.field "archivedAt" (D.nullable D.string))


projectDetailDecoder : D.Decoder ProjectDetailPayload
projectDetailDecoder =
    D.succeed ProjectDetailPayload
        |> required "name" D.string
        |> required "outcome" (D.nullable D.string)
        |> required "status" D.string
        |> required "reviewCadenceDays" D.int
        |> required "tasks" (D.list Api.taskDecoder)


saveSettings : String -> SettingsForm -> Cmd Msg
saveSettings projectId settingsForm =
    Http.request
        { method = "PATCH"
        , headers = []
        , url = "/api/v1/projects/" ++ projectId
        , body =
            Http.jsonBody
                (E.object
                    [ ( "name", E.string settingsForm.name )
                    , ( "outcome"
                      , if String.trim settingsForm.outcome == "" then
                            E.null

                        else
                            E.string settingsForm.outcome
                      )
                    , ( "status", E.string settingsForm.status )
                    , ( "reviewCadenceDays", E.int (Maybe.withDefault 1 (String.toInt settingsForm.reviewCadenceDays)) )
                    ]
                )
        , expect = Http.expectWhatever SettingsSaved
        , timeout = Nothing
        , tracker = Nothing
        }



-- LIST CONFIG (ROW_ACTIONS.move: →Next/→Waiting/→Someday, skipping the row's
-- current status; primary actions mirror project.js's template Complete/
-- Edit/Drop buttons)


moveActions : Task -> List TaskList.RowAction
moveActions task =
    List.filterMap identity
        [ if task.status /= "next" then
            Just (TaskList.MoveAction { label = "→ Next", danger = False, status = "next" })

          else
            Nothing
        , if task.status /= "waiting" then
            Just (TaskList.ToggleWaitingRow { label = "→ Waiting" })

          else
            Nothing
        , if task.status /= "someday" then
            Just (TaskList.MoveAction { label = "→ Someday", danger = False, status = "someday" })

          else
            Nothing
        ]


primaryActions : Task -> List TaskList.RowAction
primaryActions _ =
    [ TaskList.CompleteAction { label = "Complete", danger = False }
    , TaskList.ExtraAction { label = "Edit", danger = False }
    , TaskList.DropAction { label = "Drop" }
    ]


listConfig : TaskList.Config
listConfig =
    { loadingView = div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]
    , emptyMessage = "No tasks are linked to this project yet."
    , compactRow = False
    , rightLabel = \task -> task.status
    , extraMeta = \_ -> []
    , notesText = \task -> task.notes
    , primaryActions = primaryActions
    , moveActions = moveActions
    , waitingPrefill = \_ -> ""
    }



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        MissingProjectId ->
            Ui.bannerView (Ui.warn "Missing project id.")

        Loading _ ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ h1 [ class "js-project-name" ] [ text state.projectName ]
                , viewSettingsPanel state
                , case state.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        Ui.hiddenBannerView
                , viewTasksPanel state
                , viewModal state
                ]


viewSettingsPanel : State -> Html Msg
viewSettingsPanel state =
    section [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text "Project settings" ] ]
        , div [ class "body" ]
            [ form [ class "form-grid", onSubmit SubmitSettings ]
                [ field "project-name" "Name" [ input [ class "input", id "project-name", type_ "text", value state.settingsForm.name, onInput SetName ] [] ]
                , field "project-outcome" "Outcome" [ textarea [ class "input", id "project-outcome", value state.settingsForm.outcome, onInput SetOutcome ] [] ]
                , div [ class "form-grid columns-2" ]
                    [ field "project-status"
                        "Status"
                        [ selectInput SetStatus
                            state.settingsForm.status
                            [ ( "active", "Active" ), ( "on_hold", "On hold" ), ( "completed", "Completed" ), ( "dropped", "Dropped" ) ]
                        ]
                    , field "reviewCadenceDays"
                        "Review cadence"
                        [ input
                            [ class "input"
                            , id "reviewCadenceDays"
                            , type_ "number"
                            , A.min "1"
                            , value state.settingsForm.reviewCadenceDays
                            , onInput SetReviewCadence
                            ]
                            []
                        ]
                    ]
                , div [ class "actions" ]
                    [ button [ class "btn", type_ "submit" ] [ text "Save project" ] ]
                ]
            ]
        ]


viewTasksPanel : State -> Html Msg
viewTasksPanel state =
    section [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text "Tasks" ] ]
        , div [ class "body list" ] [ Html.map ListMsg (TaskList.view listConfig state.list) ]
        ]



-- MODAL VIEW (same single-form adaptation Ready.elm established)


viewModal : State -> Html Msg
viewModal state =
    case state.modal of
        Nothing ->
            div [ class "modal-backdrop", hidden True ] []

        Just edit ->
            div [ class "modal-backdrop", onClick CloseModal ]
                [ div
                    [ class "w-[min(720px,100%)] max-h-[90vh] overflow-auto border border-solid border-rule rounded-3 bg-bg [box-shadow:var(--shadow-lg)]" ]
                    [ modalHeader edit
                    , div [ class "stack p-5" ]
                        [ viewModalBanner edit.banner
                        , editForm state edit
                        ]
                    ]
                ]


modalHeader : Edit -> Html Msg
modalHeader edit =
    header [ class "sticky top-0 bg-bg-2 py-4 px-5 flex justify-between items-center [border-bottom:1px_solid_var(--color-rule)]" ]
        [ div [ class "stack-tight" ]
            [ Html.p [ class "text-muted text-label font-semibold tracking-label leading-label mb-2 uppercase" ] [ text "Edit task" ]
            , h2 [] [ text edit.title ]
            ]
        , button [ class "btn ghost", type_ "button", onClick CloseModal ] [ text "Close" ]
        ]


viewModalBanner : Maybe Ui.Banner -> Html Msg
viewModalBanner banner =
    case banner of
        Just b ->
            Ui.bannerView b

        Nothing ->
            Ui.hiddenBannerView


editForm : State -> Edit -> Html Msg
editForm state edit =
    form [ class "form-grid", onSubmit SubmitEdit ]
        [ field "title" "Title" [ input [ class "input", id "title", type_ "text", value edit.title, onInput SetEditTitle ] [] ]
        , field "status"
            "Status"
            [ selectInput SetEditStatus
                edit.status
                [ ( "inbox", "Inbox" ), ( "next", "Next action" ), ( "waiting", "Waiting on" ), ( "someday", "Someday / Maybe" ) ]
            ]
        , div [ class "form-grid columns-2" ]
            [ field "editProjectId"
                "Project"
                [ selectInput SetEditProject edit.projectId (( "", "No project" ) :: List.map (\p -> ( p.id, p.name )) state.projects) ]
            , field "editContext"
                "Context"
                [ selectInput SetEditContext
                    edit.context
                    (( "", "No context" )
                        :: (state.contexts
                                |> List.filter (\c -> c.archivedAt == Nothing)
                                |> List.map (\c -> ( c.label, c.label ))
                           )
                    )
                ]
            ]
        , div [ class "form-grid columns-2" ]
            [ field "editEnergy"
                "Energy"
                [ selectInput SetEditEnergy edit.energy [ ( "", "Open" ), ( "low", "Low" ), ( "medium", "Medium" ), ( "high", "High" ) ] ]
            , field "editTimeEstimateMinutes"
                "Time estimate (minutes)"
                [ input [ class "input", id "editTimeEstimateMinutes", type_ "number", A.min "1", value edit.timeEstimateMinutes, onInput SetEditMinutes ] [] ]
            ]
        , div [ class "form-grid columns-2" ]
            [ field "editDueAt"
                "Due (ISO-8601, blank to clear)"
                [ input [ class "input", id "editDueAt", type_ "text", value edit.dueAt, onInput SetEditDue ] [] ]
            , field "editDeferUntil"
                "Defer until (ISO-8601, blank to clear)"
                [ input [ class "input", id "editDeferUntil", type_ "text", value edit.deferUntil, onInput SetEditDefer ] [] ]
            ]
        , div [ class ("field" ++ hideUnless (edit.status == "waiting")) ]
            [ label [ for "editWaitingOn" ] [ text "Waiting on" ]
            , input [ class "input", id "editWaitingOn", type_ "text", value edit.waitingOn, onInput SetEditWaitingOn ] []
            ]
        , field "editPriority"
            "Priority"
            [ selectInput SetEditPriority edit.priority [ ( "", "None" ), ( "low", "Low" ), ( "normal", "Normal" ), ( "high", "High" ) ] ]
        , field "editTags"
            "Tags (comma-separated)"
            [ input [ class "input", id "editTags", type_ "text", value edit.tags, onInput SetEditTags ] [] ]
        , field "editParentTaskId"
            "Parent task id"
            [ input [ class "input", id "editParentTaskId", type_ "text", value edit.parentTaskId, onInput SetEditParent ] [] ]
        , field "editNotes"
            "Notes"
            [ textarea [ class "input", id "editNotes", value edit.notes, onInput SetEditNotes ] [] ]
        , div [ class "actions" ]
            [ button [ class "btn", type_ "submit" ] [ text "Save" ]
            , button [ class "btn ghost", type_ "button", onClick CloseModal ] [ text "Cancel" ]
            ]
        ]


field : String -> String -> List (Html Msg) -> Html Msg
field fieldId labelText controls =
    div [ class "field" ]
        (label [ for fieldId ] [ text labelText ] :: controls)


selectInput : (String -> Msg) -> String -> List ( String, String ) -> Html Msg
selectInput toMsg current options =
    select [ class "input", onInput toMsg ]
        (List.map
            (\( v, l ) -> option [ value v, selected (v == current) ] [ text l ])
            options
        )


hideUnless : Bool -> String
hideUnless shown =
    if shown then
        ""

    else
        " hidden"


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
