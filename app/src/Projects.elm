-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Projects exposing (main)

{-| The project list: a "New project" form over the shared `ProjectTable`, and
the archived projects below it.

The table (row shape, filters, sorters, row cells) is `ProjectTable.elm`, shared
with the Weekly review's two project panels. This page's row actions are a link to
`/project.html?project=…` and "Archive project"; the review's is "Mark reviewed".
Rows come from `GET /api/v1/projects` — the table decodes the whole payload (the
cadence/last-reviewed fields included).

Archiving hides every open task of a project and its subprojects at once, so it
takes two clicks: "Archive project" turns the row's actions into "Confirm
archive" / "Cancel". The archived projects (`GET /api/v1/projects/archived`, which
`GET /api/v1/projects` leaves out) sit in a collapsed section under the table,
each with "Restore". Either write refetches both lists.
-}

import Api
import Browser
import Html exposing (Html, button, div, form, header, input, section, span, table, td, text, textarea)
import Html.Attributes exposing (class, disabled, id, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Html.Keyed
import Http
import Json.Decode as D
import Json.Encode as E
import ProjectTable
import Ui
import Url



-- MODEL


type alias NewProject =
    { name : String, outcome : String }


{-| One row of `GET /api/v1/projects/archived`: the project and how many of its
open tasks and stopped series the archive holds. -}
type alias ArchivedProject =
    { project : String, count : Int }


{-| What `POST /api/v1/projects/:id/archive` and `/restore` answer: the project
and how many tasks and recurring series the write moved. -}
type alias ArchiveResult =
    { project : String, tasks : Int, series : Int }


type alias State =
    { projects : List ProjectTable.Project
    , archived : List ArchivedProject
    , confirmingArchive : Maybe String
    , filters : ProjectTable.Filters
    , newProject : NewProject
    , banner : Maybe Ui.Banner
    , busy : Bool
    }


type Model
    = Loading
    | Failed String
    | Loaded State


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, fetchProjects )



-- UPDATE


type Msg
    = GotProjects (Result Http.Error (List ProjectTable.Project))
    | Reloaded (Result Http.Error (List ProjectTable.Project))
    | SetName String
    | SetOutcome String
    | Submit
    | Created (Result Http.Error ())
    | SetQuery String
    | SetStatus String
    | SetSort String
    | ResetFilters
    | GotArchived (Result Http.Error (List ArchivedProject))
    | AskArchive String
    | CancelArchive
    | ConfirmArchive String
    | Archived (Result Http.Error ArchiveResult)
    | Restore String
    | Restored (Result Http.Error ArchiveResult)


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotProjects (Ok projects), _ ) ->
            ( Loaded
                { projects = projects
                , archived = []
                , confirmingArchive = Nothing
                , filters = ProjectTable.defaultFilters
                , newProject = { name = "", outcome = "" }
                , banner = Nothing
                , busy = False
                }
            , fetchArchived
            )

        ( GotProjects (Err err), _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( Reloaded (Ok projects), Loaded state ) ->
            ( Loaded { state | projects = projects, busy = False }, Cmd.none )

        ( Reloaded (Err err), Loaded state ) ->
            ( Loaded { state | busy = False, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        ( SetName v, Loaded state ) ->
            ( Loaded { state | newProject = setName v state.newProject }, Cmd.none )

        ( SetOutcome v, Loaded state ) ->
            ( Loaded { state | newProject = setOutcome v state.newProject }, Cmd.none )

        ( Submit, Loaded state ) ->
            case String.trim state.newProject.name of
                "" ->
                    ( Loaded { state | banner = Just (Ui.warn "Enter a project name.") }, Cmd.none )

                name ->
                    ( Loaded { state | busy = True }, createProject name (String.trim state.newProject.outcome) )

        ( Created (Ok ()), Loaded state ) ->
            ( Loaded { state | banner = Nothing }, fetchProjectsReload )

        ( Created (Err err), Loaded state ) ->
            ( Loaded { state | busy = False, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        ( SetQuery raw, Loaded state ) ->
            ( Loaded (mapFilters (\f -> { f | query = raw }) state), Cmd.none )

        ( SetStatus raw, Loaded state ) ->
            ( Loaded (mapFilters (\f -> { f | status = nonEmpty raw }) state), Cmd.none )

        ( SetSort raw, Loaded state ) ->
            ( Loaded (mapFilters (\f -> { f | sort = raw }) state), Cmd.none )

        ( ResetFilters, Loaded state ) ->
            ( Loaded (mapFilters (\_ -> ProjectTable.defaultFilters) state), Cmd.none )

        ( GotArchived (Ok archived), Loaded state ) ->
            ( Loaded { state | archived = archived }, Cmd.none )

        ( GotArchived (Err err), Loaded state ) ->
            ( Loaded { state | banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        ( AskArchive projectId, Loaded state ) ->
            ( Loaded { state | confirmingArchive = Just projectId }, Cmd.none )

        ( CancelArchive, Loaded state ) ->
            ( Loaded { state | confirmingArchive = Nothing }, Cmd.none )

        ( ConfirmArchive projectId, Loaded state ) ->
            ( Loaded { state | busy = True, confirmingArchive = Nothing }, archiveProject projectId )

        ( Archived result, Loaded state ) ->
            ( Loaded (afterArchiveWrite archiveVerbs result state), refetchBoth )

        ( Restore projectId, Loaded state ) ->
            ( Loaded { state | busy = True }, restoreProject projectId )

        ( Restored result, Loaded state ) ->
            ( Loaded (afterArchiveWrite restoreVerbs result state), refetchBoth )

        _ ->
            ( model, Cmd.none )


{-| Both writes end the same way: say what moved (or why nothing did) and let
the refetch clear `busy`. A failed write still refetches, so the lists show what
the store actually holds. -}
afterArchiveWrite : Verbs -> Result Http.Error ArchiveResult -> State -> State
afterArchiveWrite verbs result state =
    case result of
        Ok moved ->
            { state | banner = Just (archiveBanner verbs moved) }

        Err err ->
            { state | banner = Just (Ui.warn (Api.httpErrorLabel err)) }


{-| How a banner names the write: "Nothing to archive", "Archived …". -}
type alias Verbs =
    { infinitive : String, past : String }


archiveVerbs : Verbs
archiveVerbs =
    { infinitive = "archive", past = "Archived" }


restoreVerbs : Verbs
restoreVerbs =
    { infinitive = "restore", past = "Restored" }


{-| A project with no open task and no series has nothing to move, so its row
stays where it was; the banner says so rather than reporting a success. -}
archiveBanner : Verbs -> ArchiveResult -> Ui.Banner
archiveBanner verbs moved =
    if moved.tasks == 0 && moved.series == 0 then
        Ui.warn ("Nothing to " ++ verbs.infinitive ++ ": " ++ moved.project ++ " has no open tasks.")

    else
        Ui.success (verbs.past ++ " " ++ moved.project ++ " (" ++ movedLabel moved ++ ").")


movedLabel : ArchiveResult -> String
movedLabel moved =
    String.join ", "
        (plural moved.tasks "task"
            :: (if moved.series > 0 then
                    [ plural moved.series "recurring series" ]

                else
                    []
               )
        )


plural : Int -> String -> String
plural n noun =
    String.fromInt n
        ++ " "
        ++ (if n == 1 || String.endsWith "series" noun then
                noun

            else
                noun ++ "s"
           )


mapFilters : (ProjectTable.Filters -> ProjectTable.Filters) -> State -> State
mapFilters f state =
    { state | filters = f state.filters }


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw


setName : String -> NewProject -> NewProject
setName v np =
    { np | name = v }


setOutcome : String -> NewProject -> NewProject
setOutcome v np =
    { np | outcome = v }



-- HTTP


projectsUrl : String
projectsUrl =
    "/api/v1/projects"


fetchProjects : Cmd Msg
fetchProjects =
    Api.getTasks GotProjects (D.list ProjectTable.projectDecoder) projectsUrl


fetchProjectsReload : Cmd Msg
fetchProjectsReload =
    Api.getTasks Reloaded (D.list ProjectTable.projectDecoder) projectsUrl


archivedUrl : String
archivedUrl =
    projectsUrl ++ "/archived"


{-| A project id is its Taskwarrior `project:` string, which may carry dots and
anything else a name can, so it is encoded as one path segment. -}
projectActionUrl : String -> String -> String
projectActionUrl projectId action =
    projectsUrl ++ "/" ++ Url.percentEncode projectId ++ "/" ++ action


fetchArchived : Cmd Msg
fetchArchived =
    Api.getTasks GotArchived (D.list archivedDecoder) archivedUrl


refetchBoth : Cmd Msg
refetchBoth =
    Cmd.batch [ fetchProjectsReload, fetchArchived ]


archiveProject : String -> Cmd Msg
archiveProject projectId =
    postArchiveWrite Archived (projectActionUrl projectId "archive")


restoreProject : String -> Cmd Msg
restoreProject projectId =
    postArchiveWrite Restored (projectActionUrl projectId "restore")


postArchiveWrite : (Result Http.Error ArchiveResult -> Msg) -> String -> Cmd Msg
postArchiveWrite toMsg url =
    Http.post
        { url = url
        , body = Http.emptyBody
        , expect = Http.expectJson toMsg archiveResultDecoder
        }


archivedDecoder : D.Decoder ArchivedProject
archivedDecoder =
    D.map2 ArchivedProject
        (D.field "project" D.string)
        (D.field "count" D.int)


archiveResultDecoder : D.Decoder ArchiveResult
archiveResultDecoder =
    D.map3 ArchiveResult
        (D.field "project" D.string)
        (D.field "tasks" D.int)
        (D.field "series" D.int)


createProject : String -> String -> Cmd Msg
createProject name outcome =
    Http.post
        { url = projectsUrl
        , body =
            Http.jsonBody
                (E.object
                    ([ ( "name", E.string name ) ]
                        ++ (if outcome == "" then
                                []

                            else
                                [ ( "outcome", E.string outcome ) ]
                           )
                    )
                )
        , expect = Http.expectWhatever Created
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
                [ viewNewProjectPanel state
                , case state.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        text ""
                , viewProjectTable state
                , viewArchived state
                ]


viewNewProjectPanel : State -> Html Msg
viewNewProjectPanel state =
    section [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text "New project" ] ]
        , div [ class "body" ]
            [ form [ class "form-grid", onSubmit Submit ]
                [ div [ class "field" ]
                    [ Html.label [ Html.Attributes.for "name" ] [ text "Name" ]
                    , input [ class "input", id "name", type_ "text", value state.newProject.name, onInput SetName ] []
                    ]
                , div [ class "field" ]
                    [ Html.label [ Html.Attributes.for "outcome" ] [ text "Outcome" ]
                    , textarea [ class "input", id "outcome", value state.newProject.outcome, onInput SetOutcome ] []
                    ]
                , div [ class "actions" ]
                    [ button [ class "btn", type_ "submit", disabled state.busy ] [ text "Create project" ] ]
                ]
            ]
        ]


viewProjectTable : State -> Html Msg
viewProjectTable state =
    let
        rows =
            ProjectTable.selectRows state.filters state.projects
    in
    section [ class "stack" ]
        [ div [ class "flex flex-wrap items-end justify-end gap-4 mb-5 border-b border-rule" ]
            [ ProjectTable.filterControls filterMsgs state.filters state.projects ]
        , if List.isEmpty rows then
            Ui.emptyState True (emptyLabel state)

          else
            ProjectTable.tableView (tableConfig state.confirmingArchive) rows
        ]


{-| The empty sentence names which of the two emptinesses this is: no projects at
all, or none left after the toolbar narrowed the list. -}
emptyLabel : State -> String
emptyLabel state =
    if List.isEmpty state.projects then
        "No projects yet."

    else
        "No projects match the current filters."


filterMsgs : ProjectTable.FilterMsgs Msg
filterMsgs =
    { setQuery = SetQuery
    , setStatus = SetStatus
    , setSort = SetSort
    , reset = ResetFilters
    }


{-| This page's row actions: open the project's own page, and archive it — in two
steps, the row awaiting confirmation offering "Confirm archive" / "Cancel". -}
tableConfig : Maybe String -> ProjectTable.Config Msg
tableConfig confirming =
    { rowActions =
        \p ->
            ProjectTable.linkAction "Open project" ("/project.html?project=" ++ p.id)
                :: (if confirming == Just p.id then
                        [ ProjectTable.buttonAction "Confirm archive" (ConfirmArchive p.id)
                        , ProjectTable.buttonAction "Cancel" CancelArchive
                        ]

                    else
                        [ ProjectTable.buttonAction "Archive project" (AskArchive p.id) ]
                   )
    }


{-| The archived projects, collapsed under the live table; absent while there are
none. The rows reuse `table.task-table`'s cells, so they wrap on a phone the same
way the live rows do. -}
viewArchived : State -> Html Msg
viewArchived state =
    if List.isEmpty state.archived then
        text ""

    else
        Html.node "details"
            [ class "panel archived-projects" ]
            [ Html.node "summary"
                []
                [ span [ class "who" ] [ text "Archived" ]
                , span [] [ text (String.fromInt (List.length state.archived)) ]
                ]
            , table [ class "task-table archived-table" ]
                [ Html.Keyed.node "tbody"
                    []
                    (List.map (\a -> ( a.project, archivedRow state.busy a )) state.archived)
                ]
            ]


archivedRow : Bool -> ArchivedProject -> Html Msg
archivedRow busy archived =
    Html.tr [ class "archived-row" ]
        [ td [ class "c-desc" ]
            [ div [ class "desc-line" ] [ span [ class "desc font-semibold" ] [ text archived.project ] ] ]
        , td [ class "c-meta text-fg-2" ] [ text (plural archived.count "archived item") ]
        , td [ class "c-actions" ]
            [ div [ class "actions" ]
                [ button [ class "btn ghost", type_ "button", disabled busy, onClick (Restore archived.project) ] [ text "Restore" ] ]
            ]
        ]


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
