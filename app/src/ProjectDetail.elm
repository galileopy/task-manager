-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module ProjectDetail exposing (main)

{-| Elm spike: port of app/views/project.js.

A single project's settings form (name/outcome/status/review cadence) plus its
linked tasks, rendered as the shared `CatalogTable`.

Unlike the other list pages this one does **not** fetch its rows from a list
endpoint: `GET /api/v1/project/:id` returns the project's metadata *and* its
tasks in one payload — each task decorated for the table and carrying its raw
`record` for the edit modal. The "reload after write" path re-fetches the whole
project (matching project.js's own `load()`, which reloads project + contexts +
projects together after any task action or settings save).

"Edit…" is passed to the table through `extraMenuItems` and comes back as
`CatalogTable.Extra "edit" uuid`; this page interprets it, opening the same
single-modal-form adaptation of task-editor.js's window.prompt() sequence that
Ready.elm established.

Adaptation (mirrors Inbox.elm's flags-in precedent): `?project=<id>` is read
from the querystring and passed in as a flag from the host page instead of
`URLSearchParams(window.location.search)` inside Elm.
-}

import Api
import Browser
import Catalog
import CatalogTable
import Html exposing (Html, a, button, div, form, h1, header, input, label, option, section, select, span, text, textarea)
import Html.Attributes as A exposing (class, for, hidden, href, id, selected, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Json.Encode as E
import Task
import Ui
import Url



-- MODEL


type alias Project =
    { id : String, name : String }


type alias ProjectContext =
    { label : String, archivedAt : Maybe String }


{-| One project task: the decorated row the table renders, plus the raw record
the edit modal writes. -}
type alias Row =
    { row : Catalog.Task, record : Api.Task }


type alias ProjectDetailPayload =
    { name : String
    , outcome : Maybe String
    , status : String
    , reviewCadenceDays : Int
    , tasks : List Row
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
    , rows : List Row
    , filters : CatalogTable.Filters
    , table : CatalogTable.Model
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
    | SetProject String
    | SetTag String
    | SetSort String
    | SetQuery String
    | ResetFilters
    | TableMsg CatalogTable.Msg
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
    | NoOp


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
                , rows = payload.tasks
                , filters = CatalogTable.defaultFilters
                , table = CatalogTable.init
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
                    , rows = payload.tasks
                    , table = CatalogTable.settle state.table
                }
            , Cmd.none
            )

        ( GotReload (Err err), Loaded state ) ->
            ( Loaded { state | banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        ( _, Loaded state ) ->
            updateLoaded msg state

        _ ->
            ( model, Cmd.none )


updateLoaded : Msg -> State -> ( Model, Cmd Msg )
updateLoaded msg state =
    let
        mapFilters f =
            ( Loaded { state | filters = f state.filters }, Cmd.none )
    in
    case msg of
        SetProject raw ->
            mapFilters (\f -> { f | project = nonEmpty raw })

        SetTag raw ->
            mapFilters (\f -> { f | tag = nonEmpty raw })

        SetSort raw ->
            mapFilters (\f -> { f | sort = raw })

        SetQuery raw ->
            mapFilters (\f -> { f | query = raw })

        ResetFilters ->
            mapFilters (\_ -> CatalogTable.defaultFilters)

        TableMsg sub ->
            let
                ( table, cmd, out ) =
                    CatalogTable.update sub state.table

                next =
                    { state | table = table }
            in
            case out of
                CatalogTable.Extra _ uuid ->
                    ( Loaded { next | modal = openEditFor next uuid }, Cmd.map TableMsg cmd )

                CatalogTable.Reload ->
                    ( Loaded next, Cmd.batch [ Cmd.map TableMsg cmd, reload state.projectId ] )

                -- None, and Reordered: this page renders no move column.
                _ ->
                    ( Loaded next, Cmd.map TableMsg cmd )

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


{-| The settings form's own error wins over the table's — it is the one the user
just triggered by hitting Save. -}
orElse : Maybe a -> Maybe a -> Maybe a
orElse first second =
    case first of
        Just _ ->
            first

        Nothing ->
            second


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw


{-| Seed the modal from the row's raw record. A uuid with no row (the list moved
under the click) simply opens nothing. -}
openEditFor : State -> String -> Maybe Edit
openEditFor state uuid =
    state.rows
        |> List.filter (\r -> r.row.uuid == uuid)
        |> List.head
        |> Maybe.map (\r -> editFromTask r.record)


editFromTask : Api.Task -> Edit
editFromTask task =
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
        , ( "waitingOn", blockerFor edit.status edit.waitingOn )
        , ( "priority", nullable edit.priority )
        , ( "tags", E.list E.string tagList )
        , ( "parentTaskId", nullable edit.parentTaskId )
        ]


{-| The "Waiting on" input is only hidden — not emptied — when the status leaves
waiting, so the stale value must not go out with the write: the server rejects a
blocker on a task outside the waiting bucket. Anything else is an explicit clear.
-}
blockerFor : String -> String -> E.Value
blockerFor status who =
    if status == "waiting" && String.trim who /= "" then
        E.string (String.trim who)

    else
        E.null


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
        (httpGetTask ("/api/v1/project/" ++ projectId) projectDetailDecoder)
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
        |> required "tasks" (D.list rowDecoder)


rowDecoder : D.Decoder Row
rowDecoder =
    D.map2 Row
        Catalog.taskDecoder
        (D.field "record" Api.taskDecoder)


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
                [ div [ class "toolbar" ]
                    [ h1 [ class "js-project-name" ] [ text state.projectName ]
                    , a [ class "btn ghost js-project-flow", href ("/flow.html?project=" ++ Url.percentEncode state.projectId) ] [ text "Flow board" ]
                    ]
                , viewSettingsPanel state
                , case orElse state.banner state.table.banner of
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
    let
        source =
            List.map .row state.rows

        opts =
            Catalog.projectOptions source

        tags =
            Catalog.tagOptions source

        rows =
            CatalogTable.selectRows state.filters opts tags source
    in
    section [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text "Tasks" ] ]
        , div [ class "body" ]
            [ div [ class "flex flex-wrap items-end justify-end gap-4 mb-5 border-b border-rule" ]
                [ CatalogTable.filterControls filterMsgs state.filters opts tags ]
            , if List.isEmpty rows then
                div [ class "tab-empty" ] [ text "No tasks are linked to this project yet." ]

              else
                Html.map TableMsg
                    (CatalogTable.tableView
                        { rowOpts = CatalogTable.defaultRowOpts, extraMenuItems = editMenuItem }
                        state.table
                        rows
                    )
            ]
        ]


{-| The one menu item the table doesn't own — see the module doc. -}
editMenuItem : Catalog.Task -> List CatalogTable.MenuItem
editMenuItem _ =
    [ { icon = "edit", cls = "edit-toggle", label = "Edit…", action = "edit" } ]


filterMsgs : CatalogTable.FilterMsgs Msg
filterMsgs =
    { setQuery = SetQuery
    , setProject = SetProject
    , setTag = SetTag
    , setSort = SetSort
    , reset = ResetFilters
    }



-- MODAL VIEW (same single-form adaptation Ready.elm established)


viewModal : State -> Html Msg
viewModal state =
    case state.modal of
        Nothing ->
            div [ class "modal-backdrop", hidden True ] []

        Just edit ->
            -- Ui.modal, not a hand-rolled backdrop: it stops the click from
            -- bubbling out of the dialog. The hand-rolled one here put
            -- `onClick CloseModal` on the backdrop with nothing swallowing it
            -- inside, so touching any field closed the form under you.
            Ui.modal
                { onClose = CloseModal, noOp = NoOp, kicker = "Edit task", title = edit.title }
                [ div [ class "stack p-5" ]
                    [ viewModalBanner edit.banner
                    , editForm state edit
                    ]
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
        , subscriptions = \_ -> Sub.map TableMsg CatalogTable.subscriptions
        }
