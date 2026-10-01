-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Ready exposing (main)

{-| The Ready page: what is actionable right now, under a capacity filter
(context / max energy / max minutes).

Rows come from `GET /api/v1/ready`, which returns them already decorated for the
shared `CatalogTable` **plus** the raw task `record` — the decorated row carries
what a row displays, the record carries what the edit modal writes (status,
context, energy, estimate, defer, notes, priority, parent…). The two travel
together so opening the modal needs no second request.

"Edit…" is a menu item the table does not own: it is passed in through
`extraMenuItems` and comes back as `CatalogTable.Extra "edit" uuid`, which this
page intercepts to open its modal. The table knows nothing about editing.

The boot lists (contexts, projects, default context) stay three separate GETs.
They don't change per filter change, and the ready fetch re-runs on every one.

Adaptation away from a browser API Elm lacks: task-editor.js's Edit flow is a
**sequence of `window.prompt()` calls** (title, notes, status, project, context,
energy, estimate, due, defer, waiting-on, priority, tags, parent), where
cancelling any one aborts the whole edit. Here it is a single modal form (same
shape as Inbox's clarify modal) with every field visible at once, and the
enumerated fields are selects rather than free text.

-}

import Api
import Browser
import Catalog
import CatalogTable
import Html exposing (Html, button, div, form, input, label, option, select, text, textarea)
import Html.Attributes as A exposing (class, for, hidden, id, placeholder, selected, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Encode as E
import Task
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


{-| The capacity filter — the page's own controls, distinct from the table's
project/tag/search toolbar. These are query params: changing them refetches. -}
type alias Capacity =
    { context : String, maxEnergy : String, maxMinutes : String }


{-| One ready task: the decorated row the table renders, plus the raw record the
edit modal writes. -}
type alias Row =
    { row : Catalog.Task, record : Api.Task }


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
    , capacity : Capacity
    , rows : List Row
    , filters : CatalogTable.Filters
    , table : CatalogTable.Model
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
    | GotRows (Result Http.Error (List Row))
    | SetContextFilter String
    | SetEnergyFilter String
    | SetMinutesFilter String
    | ApplyCapacity
    | SetProject String
    | SetTag String
    | SetSort String
    | SetQuery String
    | ResetFilters
    | TableMsg CatalogTable.Msg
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
                capacity =
                    { context = boot.defaultContext, maxEnergy = "", maxMinutes = "" }
            in
            ( Loaded
                { contexts = boot.contexts
                , projects = boot.projects
                , capacity = capacity
                , rows = []
                , filters = CatalogTable.defaultFilters
                , table = CatalogTable.init
                , modal = Nothing
                }
            , fetchReady capacity
            )

        ( GotBoot (Err err), _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( GotRows (Ok rows), Loaded state ) ->
            ( Loaded { state | rows = rows, table = CatalogTable.settle state.table }, Cmd.none )

        ( GotRows (Err err), Loaded state ) ->
            ( Loaded (withTableBanner state (Api.httpErrorLabel err)), Cmd.none )

        ( _, Loaded state ) ->
            updateLoaded msg state

        _ ->
            ( model, Cmd.none )


updateLoaded : Msg -> State -> ( Model, Cmd Msg )
updateLoaded msg state =
    let
        mapFilters f =
            ( Loaded { state | filters = f state.filters }, Cmd.none )

        mapCapacity f =
            ( Loaded { state | capacity = f state.capacity }, Cmd.none )
    in
    case msg of
        SetContextFilter v ->
            mapCapacity (\f -> { f | context = v })

        SetEnergyFilter v ->
            mapCapacity (\f -> { f | maxEnergy = v })

        SetMinutesFilter v ->
            mapCapacity (\f -> { f | maxMinutes = v })

        ApplyCapacity ->
            ( Loaded state, fetchReady state.capacity )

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
                    ( Loaded next, Cmd.batch [ Cmd.map TableMsg cmd, fetchReady state.capacity ] )

                -- None, and Reordered: this page renders no move column.
                _ ->
                    ( Loaded next, Cmd.map TableMsg cmd )

        CloseModal ->
            ( Loaded { state | modal = Nothing }, Cmd.none )

        ModalWrote (Ok ()) ->
            ( Loaded { state | modal = Nothing }, fetchReady state.capacity )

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


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw


withTableBanner : State -> String -> State
withTableBanner state message =
    let
        t =
            state.table
    in
    { state | table = { t | busyId = Nothing, banner = Just (Ui.warn message) } }


setModalBanner : State -> Ui.Banner -> State
setModalBanner state banner =
    { state | modal = Maybe.map (\edit -> { edit | banner = Just banner }) state.modal }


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


{-| Mirrors buildPayload() in task-editor.js — "leave empty to clear" per field,
except title and status (which fall back to themselves, never cleared). -}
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


rowDecoder : D.Decoder Row
rowDecoder =
    D.map2 Row
        Catalog.taskDecoder
        (D.field "record" Api.taskDecoder)


fetchReady : Capacity -> Cmd Msg
fetchReady capacity =
    Http.get
        { url = readyUrl capacity
        , expect = Http.expectJson GotRows (D.field "tasks" (D.list rowDecoder))
        }


readyUrl : Capacity -> String
readyUrl capacity =
    case queryParams capacity of
        [] ->
            "/api/v1/ready"

        params ->
            "/api/v1/ready?" ++ String.join "&" params


queryParams : Capacity -> List String
queryParams capacity =
    List.filterMap identity
        [ nonBlankParam "context" capacity.context
        , nonBlankParam "max_energy" capacity.maxEnergy
        , nonBlankParam "max_minutes" capacity.maxMinutes
        ]


nonBlankParam : String -> String -> Maybe String
nonBlankParam key v =
    if String.trim v == "" then
        Nothing

    else
        Just (key ++ "=" ++ String.trim v)



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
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
            div [ class "stack" ]
                [ viewCapacity state
                , case state.table.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        Ui.hiddenBannerView
                , div [ class "flex flex-wrap items-end justify-end gap-4 mb-5 border-b border-rule" ]
                    [ CatalogTable.filterControls filterMsgs state.filters opts tags ]
                , if List.isEmpty rows then
                    div [ class "tab-empty" ] [ text "No ready tasks match these filters." ]

                  else
                    Html.map TableMsg
                        (CatalogTable.tableView
                            -- Every row here is already `next`, so the menu's
                            -- Next item would be a no-op.
                            { rowOpts = { showNext = False, hideSomeday = False }
                            , extraMenuItems = editMenuItem
                            }
                            state.table
                            rows
                        )
                , viewModal state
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


viewCapacity : State -> Html Msg
viewCapacity state =
    form [ class "toolbar", onSubmit ApplyCapacity ]
        [ select [ class "input", onInput SetContextFilter ]
            (option [ value "", selected (state.capacity.context == "") ] [ text "Any context" ]
                :: (state.contexts
                        |> List.filter (\c -> c.archivedAt == Nothing)
                        |> List.map
                            (\c ->
                                option [ value c.label, selected (c.label == state.capacity.context) ] [ text c.label ]
                            )
                   )
            )
        , select [ class "input", onInput SetEnergyFilter ]
            [ option [ value "", selected (state.capacity.maxEnergy == "") ] [ text "Any energy" ]
            , option [ value "low", selected (state.capacity.maxEnergy == "low") ] [ text "Low" ]
            , option [ value "medium", selected (state.capacity.maxEnergy == "medium") ] [ text "Medium" ]
            , option [ value "high", selected (state.capacity.maxEnergy == "high") ] [ text "High" ]
            ]
        , input
            [ class "input"
            , type_ "number"
            , A.min "1"
            , placeholder "Max minutes"
            , value state.capacity.maxMinutes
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
        [ Ui.textField { id = "title", label = "Title", value = edit.title, onInput = SetEditTitle, attrs = [] }
        , Ui.selectField
            { id = "status"
            , label = "Status"
            , value = edit.status
            , onInput = SetEditStatus
            , options = [ ( "inbox", "Inbox" ), ( "next", "Next action" ), ( "waiting", "Waiting on" ), ( "someday", "Someday / Maybe" ) ]
            }
        , div [ class "form-grid columns-2" ]
            [ Ui.selectField
                { id = "projectId"
                , label = "Project"
                , value = edit.projectId
                , onInput = SetEditProject
                , options = ( "", "No project" ) :: List.map (\p -> ( p.id, p.name )) state.projects
                }
            , Ui.selectField
                { id = "context"
                , label = "Context"
                , value = edit.context
                , onInput = SetEditContext
                , options =
                    ( "", "No context" )
                        :: (state.contexts
                                |> List.filter (\c -> c.archivedAt == Nothing)
                                |> List.map (\c -> ( c.label, c.label ))
                           )
                }
            ]
        , div [ class "form-grid columns-2" ]
            [ Ui.selectField
                { id = "energy"
                , label = "Energy"
                , value = edit.energy
                , onInput = SetEditEnergy
                , options = [ ( "", "Open" ), ( "low", "Low" ), ( "medium", "Medium" ), ( "high", "High" ) ]
                }
            , Ui.numberField
                { id = "timeEstimateMinutes", label = "Time estimate (minutes)", value = edit.timeEstimateMinutes, onInput = SetEditMinutes, attrs = [] }
            ]
        , div [ class "form-grid columns-2" ]
            [ Ui.textField { id = "dueAt", label = "Due (ISO-8601, blank to clear)", value = edit.dueAt, onInput = SetEditDue, attrs = [] }
            , Ui.textField { id = "deferUntil", label = "Defer until (ISO-8601, blank to clear)", value = edit.deferUntil, onInput = SetEditDefer, attrs = [] }
            ]
        , div [ class ("field" ++ hideUnless (edit.status == "waiting")) ]
            [ label [ for "waitingOn" ] [ text "Waiting on" ]
            , input [ class "input", id "waitingOn", type_ "text", value edit.waitingOn, onInput SetEditWaitingOn ] []
            ]
        , Ui.selectField
            { id = "priority"
            , label = "Priority"
            , value = edit.priority
            , onInput = SetEditPriority
            , options = [ ( "", "None" ), ( "low", "Low" ), ( "normal", "Normal" ), ( "high", "High" ) ]
            }
        , Ui.textField { id = "tags", label = "Tags (comma-separated)", value = edit.tags, onInput = SetEditTags, attrs = [] }
        , Ui.textField { id = "parentTaskId", label = "Parent task id", value = edit.parentTaskId, onInput = SetEditParent, attrs = [] }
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
        , subscriptions = \_ -> Sub.map TableMsg CatalogTable.subscriptions
        }
