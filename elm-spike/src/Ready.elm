module Ready exposing (main)

{-| Elm spike: port of app/views/ready.js.

A filter form (context / max energy / max minutes), the ready-task list
embedded as a `TaskList` (extracted in E2.5) instance — each row has its own
Complete/Edit/Drop buttons (TaskList's `primaryActions`) plus the
ROW_ACTIONS.move preset (`moveActions`) — →Waiting/→Someday, since every row
here is already status "next" so →Next never renders — and an edit modal.

This page keeps its filter bar and edit modal local (per the phase's
guidance: behavior that exists on only one page stays on that page). The
Edit button is wired through TaskList's `ExtraAction`/`Extra` escape hatch:
TaskList fires `Extra task` and never interprets it itself — Ready
intercepts that message in its own `update` (before delegating anything
else to `TaskList.update`) to open the modal, since only Ready knows what
"Edit" means.

Adaptations away from browser APIs Elm lacks (mirrors Inbox.elm's clarify
modal and Today/Someday/Waiting's inline "waiting on whom?" widget,
now living in TaskList):

1.  The JS "→ Waiting" row action uses `window.prompt("Waiting on whom?", …)`
    — replaced by TaskList's inline input revealed on the row.
2.  task-editor.js's Edit flow is a **sequence of `window.prompt()` calls**
    (title, notes, status, project name, context label, energy, time
    estimate, due date, defer date, waiting-on, priority, tags, parent id),
    cancelling any one aborts the whole edit. Here it is a single modal form
    (same shape as Inbox's clarify modal) with all fields visible at once;
    project/context/status/energy/priority become selects (as Inbox already
    does for project/context/energy) instead of free-text prompts anchored
    to a printed "available: …" list.

Shared with the other list pages via Api.elm (Task/decoder/HTTP helpers),
Ui.elm (meta tags, banner, empty state) and TaskList.elm (the list skeleton,
busy-disable action row, and waiting-on widget).
-}

import Api exposing (Task)
import Browser
import Html exposing (Html, button, div, form, h2, header, input, label, option, section, select, text, textarea)
import Html.Attributes as A exposing (class, for, hidden, id, placeholder, selected, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit, stopPropagationOn)
import Http
import Json.Decode as D
import Json.Encode as E
import Task
import TaskList
import Ui



-- MODEL


type alias Project =
    { id : String, name : String }


type alias Context =
    { label : String, archivedAt : Maybe String }


type alias Boot =
    { contexts : List Context
    , projects : List Project
    , defaultContext : String
    }


type alias Filters =
    { context : String, maxEnergy : String, maxMinutes : String }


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
    { contexts : List Context
    , projects : List Project
    , filters : Filters
    , list : TaskList.Model
    , modal : Maybe Edit
    }


type Model
    = Loading
    | Failed String
    | Loaded State


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, loadBoot )



-- UPDATE


type Msg
    = GotBoot (Result Http.Error Boot)
    | SetContextFilter String
    | SetEnergyFilter String
    | SetMinutesFilter String
    | ApplyFilters
    | ListMsg TaskList.Msg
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
    | NoOp


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotBoot (Ok boot), Loading ) ->
            let
                filters =
                    { context = boot.defaultContext, maxEnergy = "", maxMinutes = "" }

                state =
                    { contexts = boot.contexts
                    , projects = boot.projects
                    , filters = filters
                    , list = TaskList.init
                    , modal = Nothing
                    }
            in
            ( Loaded state, Cmd.map ListMsg (fetchReady filters) )

        ( GotBoot (Err err), _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( ListMsg (TaskList.Extra task), Loaded state ) ->
            ( Loaded { state | modal = Just (openEditFor task) }, Cmd.none )

        ( ListMsg sub, Loaded state ) ->
            let
                ( newList, cmd, out ) =
                    TaskList.update config sub state.list

                reloadCmd =
                    case out of
                        TaskList.Reload ->
                            Cmd.map ListMsg (fetchReady state.filters)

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
        SetContextFilter v ->
            ( Loaded (mapFilters (\f -> { f | context = v }) state), Cmd.none )

        SetEnergyFilter v ->
            ( Loaded (mapFilters (\f -> { f | maxEnergy = v }) state), Cmd.none )

        SetMinutesFilter v ->
            ( Loaded (mapFilters (\f -> { f | maxMinutes = v }) state), Cmd.none )

        ApplyFilters ->
            ( Loaded state, Cmd.map ListMsg (fetchReady state.filters) )

        CloseModal ->
            ( Loaded { state | modal = Nothing }, Cmd.none )

        ModalWrote (Ok ()) ->
            ( Loaded { state | modal = Nothing }, Cmd.map ListMsg (fetchReady state.filters) )

        ModalWrote (Err err) ->
            ( Loaded (setBanner state (Ui.warn (Api.httpErrorLabel err))), Cmd.none )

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


mapFilters : (Filters -> Filters) -> State -> State
mapFilters f state =
    { state | filters = f state.filters }


setBanner : State -> Ui.Banner -> State
setBanner state banner =
    case state.modal of
        Just edit ->
            { state | modal = Just { edit | banner = Just banner } }

        Nothing ->
            { state | modal = state.modal }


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


{-| Mirrors buildPayload() in task-editor.js — "leave empty to clear" per
field, except title (falls back to itself, never cleared) and status
(likewise). -}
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


loadBoot : Cmd Msg
loadBoot =
    Task.attempt GotBoot
        (Task.map3 Boot
            (getTask "/api/v1/contexts?include_archived=true" (D.list contextDecoder))
            (getTask "/api/v1/projects" (D.list projectDecoder))
            (getTask "/api/v1/settings" (D.field "defaultContext" (D.oneOf [ D.string, D.null "" ])))
        )


getTask : String -> D.Decoder a -> Task.Task Http.Error a
getTask url decoder =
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


contextDecoder : D.Decoder Context
contextDecoder =
    D.map2 Context
        (D.field "label" D.string)
        (D.field "archivedAt" (D.nullable D.string))


fetchReady : Filters -> Cmd TaskList.Msg
fetchReady filters =
    Api.getTasks toListMsg (D.list Api.taskDecoder) (readyUrl filters)


toListMsg : Result Http.Error (List Task) -> TaskList.Msg
toListMsg result =
    case result of
        Ok tasks ->
            TaskList.SetTasks tasks

        Err err ->
            TaskList.SetFailed (Api.httpErrorLabel err)


readyUrl : Filters -> String
readyUrl filters =
    case queryParams filters of
        [] ->
            "/api/v1/tasks/ready"

        params ->
            "/api/v1/tasks/ready?" ++ String.join "&" params


queryParams : Filters -> List String
queryParams filters =
    List.filterMap identity
        [ nonBlankParam "context" filters.context
        , nonBlankParam "max_energy" filters.maxEnergy
        , nonBlankParam "max_minutes" filters.maxMinutes
        ]


nonBlankParam : String -> String -> Maybe String
nonBlankParam key v =
    if String.trim v == "" then
        Nothing

    else
        Just (key ++ "=" ++ String.trim v)



-- LIST CONFIG


{-| ROW_ACTIONS.move: →Next/→Waiting/→Someday, skipping whichever matches the
row's current status (every row here is "next", so only →Waiting/→Someday
ever render — matches base.js's rowActions filter). -}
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


config : TaskList.Config
config =
    { loadingView = div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]
    , emptyMessage = "No ready tasks match these filters."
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
        Loading ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ viewFilters state
                , viewBanner state.modal
                , Html.map ListMsg (TaskList.view config state.list)
                , viewModal state
                ]


viewBanner : Maybe Edit -> Html Msg
viewBanner modal =
    case modal of
        Just _ ->
            text ""

        Nothing ->
            Ui.hiddenBannerView


viewFilters : State -> Html Msg
viewFilters state =
    form [ class "toolbar", onSubmit ApplyFilters ]
        [ select [ class "input", onInput SetContextFilter ]
            (option [ value "", selected (state.filters.context == "") ] [ text "Any context" ]
                :: (state.contexts
                        |> List.filter (\c -> c.archivedAt == Nothing)
                        |> List.map
                            (\c ->
                                option [ value c.label, selected (c.label == state.filters.context) ] [ text c.label ]
                            )
                   )
            )
        , select [ class "input", onInput SetEnergyFilter ]
            [ option [ value "", selected (state.filters.maxEnergy == "") ] [ text "Any energy" ]
            , option [ value "low", selected (state.filters.maxEnergy == "low") ] [ text "Low" ]
            , option [ value "medium", selected (state.filters.maxEnergy == "medium") ] [ text "Medium" ]
            , option [ value "high", selected (state.filters.maxEnergy == "high") ] [ text "High" ]
            ]
        , input
            [ class "input"
            , type_ "number"
            , A.min "1"
            , placeholder "Max minutes"
            , value state.filters.maxMinutes
            , onInput SetMinutesFilter
            ]
            []
        , button [ class "btn", type_ "submit" ] [ text "Apply" ]
        ]



-- MODAL VIEW


viewModal : State -> Html Msg
viewModal state =
    case state.modal of
        Nothing ->
            div [ class "modal-backdrop", hidden True ] []

        Just edit ->
            div [ class "modal-backdrop", onClick CloseModal ]
                [ div
                    [ class "w-[min(720px,100%)] max-h-[90vh] overflow-auto border border-solid border-rule rounded-3 bg-bg [box-shadow:var(--shadow-lg)]"
                    , stopPropagationOn "click" (D.succeed ( NoOp, True ))
                    ]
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
            [ field "projectId"
                "Project"
                [ selectInput SetEditProject edit.projectId (( "", "No project" ) :: List.map (\p -> ( p.id, p.name )) state.projects) ]
            , field "context"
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
            [ field "energy"
                "Energy"
                [ selectInput SetEditEnergy edit.energy [ ( "", "Open" ), ( "low", "Low" ), ( "medium", "Medium" ), ( "high", "High" ) ] ]
            , field "timeEstimateMinutes"
                "Time estimate (minutes)"
                [ input [ class "input", id "timeEstimateMinutes", type_ "number", A.min "1", value edit.timeEstimateMinutes, onInput SetEditMinutes ] [] ]
            ]
        , div [ class "form-grid columns-2" ]
            [ field "dueAt"
                "Due (ISO-8601, blank to clear)"
                [ input [ class "input", id "dueAt", type_ "text", value edit.dueAt, onInput SetEditDue ] [] ]
            , field "deferUntil"
                "Defer until (ISO-8601, blank to clear)"
                [ input [ class "input", id "deferUntil", type_ "text", value edit.deferUntil, onInput SetEditDefer ] [] ]
            ]
        , div [ class ("field" ++ hideUnless (edit.status == "waiting")) ]
            [ label [ for "waitingOn" ] [ text "Waiting on" ]
            , input [ class "input", id "waitingOn", type_ "text", value edit.waitingOn, onInput SetEditWaitingOn ] []
            ]
        , field "priority"
            "Priority"
            [ selectInput SetEditPriority edit.priority [ ( "", "None" ), ( "low", "Low" ), ( "normal", "Normal" ), ( "high", "High" ) ] ]
        , field "tags"
            "Tags (comma-separated)"
            [ input [ class "input", id "tags", type_ "text", value edit.tags, onInput SetEditTags ] [] ]
        , field "parentTaskId"
            "Parent task id"
            [ input [ class "input", id "parentTaskId", type_ "text", value edit.parentTaskId, onInput SetEditParent ] [] ]
        , field "notes"
            "Notes"
            [ textarea [ class "input", id "notes", value edit.notes, onInput SetEditNotes ] [] ]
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


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
