-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Projects exposing (main)

{-| The project list as a tree grid: a stats strip, a status filter, search, a
column picker and the grid itself (`ProjectTable.gridView`), subprojects nested
under their parent unless "Show flat list" is on.

Rows come from `GET /api/v1/projects`, each carrying its open work by bucket;
the Archived filter lists `GET /api/v1/projects/archived` instead, each row with
"Restore". The stats strip counts the active projects and doubles as a filter:
a click narrows the grid to the stuck ones, the ones due a review, or the ones
with no outcome.

A row's box icon archives the project in one click, and the banner that reports
it offers Undo, which restores it. The row's ⋯ menu holds the rest ("Open
project", "Edit project"). New projects are made, and existing ones edited, on
their own page, `/new-project.html` (`?project=<id>` to edit).

`?status=<segment>` opens the page on a status filter (`active`, `on_hold`,
`dropped`, `completed`, `all` or `archived`), which is how the edit page lands
the user on Archived after archiving.
-}

import Api
import Browser
import Html exposing (Html, button, div, input, label, section, span, table, td, text, tr)
import Html.Attributes exposing (attribute, checked, class, classList, disabled, href, placeholder, type_, value)
import Html.Events exposing (onClick, onInput)
import Html.Keyed
import Http
import Json.Decode as D
import ProjectTable exposing (Column, Project)
import Set exposing (Set)
import Task
import Time
import Ui
import Url



-- MODEL


{-| One row of `GET /api/v1/projects/archived`: the project and how many of its
open tasks and stopped series the archive holds. -}
type alias ArchivedProject =
    { project : String, count : Int }


{-| What `POST /api/v1/projects/:id/archive` and `/restore` answer: the project
and how many tasks and recurring series the write moved. -}
type alias ArchiveResult =
    { project : String, tasks : Int, series : Int }


type Segment
    = WithStatus String
    | AllProjects
    | ArchivedProjects


type Stat
    = Stuck
    | ReviewDue
    | NoOutcome


type Notice
    = Note Ui.Banner
    | ArchivedNote String String


type alias State =
    { projects : List Project
    , archived : List ArchivedProject
    , segment : Segment
    , stat : Maybe Stat
    , query : String
    , columns : List Column
    , columnsOpen : Bool
    , sort : ProjectTable.Sort
    , tree : Bool
    , collapsed : Set String
    , menuOpen : Maybe String
    , now : Maybe Time.Posix
    , notice : Maybe Notice
    , busy : Bool
    }


type Model
    = Loading Segment
    | Failed String
    | Loaded State


type alias Flags =
    { search : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    ( Loading (segmentFrom flags.search), fetchProjects GotProjects )


{-| Parse `?status=<segment>` out of the raw querystring flag; anything else
opens on Active. -}
segmentFrom : String -> Segment
segmentFrom search =
    search
        |> String.dropLeft 1
        |> String.split "&"
        |> List.filterMap
            (\pair ->
                case String.split "=" pair of
                    [ "status", raw ] ->
                        segmentNamed raw

                    _ ->
                        Nothing
            )
        |> List.head
        |> Maybe.withDefault (WithStatus "active")


segmentNamed : String -> Maybe Segment
segmentNamed name =
    case name of
        "all" ->
            Just AllProjects

        "archived" ->
            Just ArchivedProjects

        _ ->
            List.filterMap
                (\( segment, _ ) ->
                    if segment == WithStatus name then
                        Just segment

                    else
                        Nothing
                )
                segments
                |> List.head


initialState : Segment -> List Project -> State
initialState segment projects =
    { projects = projects
    , archived = []
    , segment = segment
    , stat = Nothing
    , query = ""
    , columns = ProjectTable.defaultColumns
    , columnsOpen = False
    , sort = ProjectTable.defaultSort
    , tree = True
    , collapsed = Set.empty
    , menuOpen = Nothing
    , now = Nothing
    , notice = Nothing
    , busy = False
    }



-- UPDATE


type Msg
    = GotProjects (Result Http.Error (List Project))
    | Reloaded (Result Http.Error (List Project))
    | GotArchived (Result Http.Error (List ArchivedProject))
    | GotNow Time.Posix
    | SetSegment Segment
    | ToggleStat Stat
    | ClearStat
    | SetQuery String
    | SetColumnsOpen Bool
    | ToggleColumn Column
    | ResetColumns
    | SortBy ProjectTable.SortKey
    | ToggleTree
    | ToggleCollapsed String
    | ToggleMenu String
    | CloseMenus
    | ArchiveProject String
    | Archived (Result Http.Error ArchiveResult)
    | Restore String
    | Restored (Result Http.Error ArchiveResult)


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotProjects (Ok projects), Loading segment ) ->
            ( Loaded (initialState segment projects), Cmd.batch [ fetchArchived, Task.perform GotNow Time.now ] )

        ( GotProjects (Err err), _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( GotNow now, Loaded state ) ->
            ( Loaded { state | now = Just now }, Cmd.none )

        ( _, Loaded state ) ->
            updateLoaded msg state |> Tuple.mapFirst Loaded

        _ ->
            ( model, Cmd.none )


updateLoaded : Msg -> State -> ( State, Cmd Msg )
updateLoaded msg state =
    case msg of
        Reloaded (Ok projects) ->
            ( { state | projects = projects, busy = False }, Cmd.none )

        Reloaded (Err err) ->
            ( { state | busy = False, notice = Just (Note (Ui.warn (Api.httpErrorLabel err))) }, Cmd.none )

        GotArchived (Ok archived) ->
            ( { state | archived = archived }, Cmd.none )

        GotArchived (Err err) ->
            ( { state | notice = Just (Note (Ui.warn (Api.httpErrorLabel err))) }, Cmd.none )

        SetSegment segment ->
            ( { state | segment = segment }, Cmd.none )

        ToggleStat stat ->
            ( { state
                | stat =
                    if state.stat == Just stat then
                        Nothing

                    else
                        Just stat
              }
            , Cmd.none
            )

        ClearStat ->
            ( { state | stat = Nothing }, Cmd.none )

        SetQuery raw ->
            ( { state | query = raw }, Cmd.none )

        SetColumnsOpen open ->
            ( { state | columnsOpen = open, menuOpen = Nothing }, Cmd.none )

        ToggleColumn column ->
            ( { state | columns = toggleColumn column state.columns }, Cmd.none )

        ResetColumns ->
            ( { state | columns = ProjectTable.defaultColumns }, Cmd.none )

        SortBy key ->
            ( { state | sort = ProjectTable.toggleSort key state.sort }, Cmd.none )

        ToggleTree ->
            ( { state | tree = not state.tree }, Cmd.none )

        ToggleCollapsed id ->
            ( { state | collapsed = toggleMember id state.collapsed }, Cmd.none )

        ToggleMenu id ->
            ( { state
                | columnsOpen = False
                , menuOpen =
                    if state.menuOpen == Just id then
                        Nothing

                    else
                        Just id
              }
            , Cmd.none
            )

        CloseMenus ->
            ( { state | menuOpen = Nothing, columnsOpen = False }, Cmd.none )

        ArchiveProject id ->
            ( { state | busy = True, menuOpen = Nothing }, archiveProject id )

        Archived result ->
            ( { state | notice = Just (archivedNotice result) }, refetchBoth )

        Restore id ->
            ( { state | busy = True }, restoreProject id )

        Restored result ->
            ( { state | notice = Just (restoredNotice result) }, refetchBoth )

        _ ->
            ( state, Cmd.none )


{-| A column keeps its place in `ProjectTable.columns` whichever order the
picker toggles them in. -}
toggleColumn : Column -> List Column -> List Column
toggleColumn column shown =
    let
        next =
            if List.member column shown then
                List.filter ((/=) column) shown

            else
                column :: shown
    in
    List.filter (\c -> List.member c next) ProjectTable.columns


toggleMember : comparable -> Set comparable -> Set comparable
toggleMember x set =
    if Set.member x set then
        Set.remove x set

    else
        Set.insert x set


{-| Any 200 archived the project: one with no open task and no series is
archived by its metadata alone, so the banner then names no counts. -}
archivedNotice : Result Http.Error ArchiveResult -> Notice
archivedNotice result =
    case result of
        Ok moved ->
            ArchivedNote moved.project
                (if moved.tasks == 0 && moved.series == 0 then
                    "Archived " ++ moved.project ++ "."

                 else
                    "Archived " ++ moved.project ++ ": " ++ movedLabel moved ++ " left every list."
                )

        Err err ->
            Note (Ui.warn (archiveErrorLabel "archive" err))


restoredNotice : Result Http.Error ArchiveResult -> Notice
restoredNotice result =
    case result of
        Ok moved ->
            Note
                (Ui.success
                    (if moved.tasks == 0 && moved.series == 0 then
                        "Restored " ++ moved.project ++ "."

                     else
                        "Restored " ++ moved.project ++ " (" ++ movedLabel moved ++ ")."
                    )
                )

        Err err ->
            Note (Ui.warn (archiveErrorLabel "restore" err))


archiveErrorLabel : String -> Http.Error -> String
archiveErrorLabel verb err =
    case err of
        Http.BadStatus 404 ->
            "There is no such project to " ++ verb ++ "."

        _ ->
            Api.httpErrorLabel err


movedLabel : ArchiveResult -> String
movedLabel moved =
    String.join ", "
        (plural moved.tasks "open task"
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



-- SELECTION


segments : List ( Segment, String )
segments =
    [ ( WithStatus "active", "Active" )
    , ( WithStatus "on_hold", "On hold" )
    , ( WithStatus "dropped", "Dropped" )
    , ( WithStatus "completed", "Completed" )
    , ( AllProjects, "All" )
    , ( ArchivedProjects, "Archived" )
    ]


segmentCount : State -> Segment -> Int
segmentCount state segment =
    case segment of
        WithStatus status ->
            List.length (List.filter (\p -> p.status == status) state.projects)

        AllProjects ->
            List.length state.projects

        ArchivedProjects ->
            List.length state.archived


inSegment : Segment -> Project -> Bool
inSegment segment p =
    case segment of
        WithStatus status ->
            p.status == status

        _ ->
            True


statMatches : Stat -> Project -> Bool
statMatches stat p =
    case stat of
        Stuck ->
            p.stuck

        ReviewDue ->
            p.reviewDue

        NoOutcome ->
            p.status == "active" && p.outcome == Nothing


matchesQuery : String -> String -> Bool
matchesQuery raw haystack =
    List.all (\t -> String.contains t (String.toLower haystack)) (String.words (String.toLower raw))


projectHaystack : Project -> String
projectHaystack p =
    String.join " "
        [ p.id
        , Maybe.withDefault "" p.outcome
        , Maybe.withDefault "" (Maybe.map .title p.nextAction)
        ]


visibleProjects : State -> List Project
visibleProjects state =
    state.projects
        |> List.filter (inSegment state.segment)
        |> List.filter (\p -> Maybe.withDefault True (Maybe.map (\s -> statMatches s p) state.stat))
        |> List.filter (projectHaystack >> matchesQuery state.query)


visibleArchived : State -> List ArchivedProject
visibleArchived state =
    List.filter (.project >> matchesQuery state.query) state.archived



-- HTTP


projectsUrl : String
projectsUrl =
    "/api/v1/projects"


fetchProjects : (Result Http.Error (List Project) -> Msg) -> Cmd Msg
fetchProjects toMsg =
    Api.getTasks toMsg (D.list ProjectTable.projectDecoder) projectsUrl


fetchArchived : Cmd Msg
fetchArchived =
    Api.getTasks GotArchived (D.list archivedDecoder) (projectsUrl ++ "/archived")


refetchBoth : Cmd Msg
refetchBoth =
    Cmd.batch [ fetchProjects Reloaded, fetchArchived ]


{-| A project id is its Taskwarrior `project:` string, which may carry dots and
anything else a name can, so it is encoded as one path segment. -}
projectActionUrl : String -> String -> String
projectActionUrl projectId action =
    projectsUrl ++ "/" ++ Url.percentEncode projectId ++ "/" ++ action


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



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading _ ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ statsStrip state
                , toolbar state
                , noticeView state
                , if state.segment == ArchivedProjects then
                    archivedView state

                  else
                    gridSection state
                ]


statsStrip : State -> Html Msg
statsStrip state =
    let
        active =
            List.filter (\p -> p.status == "active") state.projects

        count stat =
            List.length (List.filter (statMatches stat) active)

        statButton stat label sub =
            statCell (state.stat == Just stat) (ToggleStat stat) label (count stat) sub (stat /= NoOutcome)
    in
    div [ class "stat-strip", attribute "role" "group", attribute "aria-label" "Project counts" ]
        [ statCell (state.stat == Nothing) ClearStat "Active projects" (List.length active) (String.fromInt (List.length state.projects) ++ " total") False
        , statButton Stuck "Stuck" "active, no next action"
        , statButton ReviewDue "Review due" "past their cadence"
        , statButton NoOutcome "No outcome" "what does done look like?"
        ]


statCell : Bool -> Msg -> String -> Int -> String -> Bool -> Html Msg
statCell on msg label n sub alarming =
    button
        [ type_ "button"
        , class "stat"
        , classList [ ( "is-on", on ) ]
        , attribute "aria-pressed" (boolAttr on)
        , onClick msg
        ]
        [ span [ class "stat-label" ] [ text label ]
        , span [ class "stat-value", classList [ ( "text-warn", alarming && n > 0 ) ] ] [ text (String.fromInt n) ]
        , span [ class "stat-sub" ] [ text sub ]
        ]


toolbar : State -> Html Msg
toolbar state =
    div [ class "flex flex-wrap items-center justify-between gap-3" ]
        [ div [ class "segmented", attribute "role" "group", attribute "aria-label" "Status" ]
            (List.map (segmentButton state) segments)
        , div [ class "flex flex-wrap items-center gap-3" ]
            [ label [ class "flex items-center gap-2 text-caption text-fg-2" ]
                [ text "Search"
                , input
                    [ class "input w-auto py-2 px-3"
                    , type_ "search"
                    , placeholder "Name, outcome, next action"
                    , value state.query
                    , onInput SetQuery
                    ]
                    []
                ]
            , columnsMenu state
            , button [ class "btn ghost py-2 px-3", type_ "button", onClick ToggleTree ]
                [ text
                    (if state.tree then
                        "Show flat list"

                     else
                        "Group subprojects"
                    )
                ]
            ]
        ]


segmentButton : State -> ( Segment, String ) -> Html Msg
segmentButton state ( segment, label ) =
    let
        on =
            state.segment == segment
    in
    button
        [ type_ "button"
        , class "btn ghost"
        , classList [ ( "is-active", on ) ]
        , attribute "aria-pressed" (boolAttr on)
        , onClick (SetSegment segment)
        ]
        [ text label, span [ class "segment-count" ] [ text (String.fromInt (segmentCount state segment)) ] ]


columnsMenu : State -> Html Msg
columnsMenu state =
    div [ class "row-menu columns-menu" ]
        [ button
            [ class "btn ghost py-2 px-3 inline-flex items-center gap-2"
            , type_ "button"
            , attribute "aria-expanded" (boolAttr state.columnsOpen)
            , onClick (SetColumnsOpen (not state.columnsOpen))
            ]
            [ Ui.icon "columns"
            , text "Columns"
            , span [ class "text-fg-2" ]
                [ text (String.fromInt (List.length state.columns + 1) ++ "/" ++ String.fromInt (List.length ProjectTable.columns + 1)) ]
            ]
        , if state.columnsOpen then
            div [ class "menu-pop columns-pop" ]
                (label [ class "menu-item is-fixed" ] [ input [ type_ "checkbox", checked True, disabled True ] [], text "Project" ]
                    :: List.map (columnToggle state.columns) ProjectTable.columns
                    ++ [ button [ class "menu-item text-accent", type_ "button", onClick ResetColumns ] [ text "Reset to default" ] ]
                )

          else
            text ""
        ]


columnToggle : List Column -> Column -> Html Msg
columnToggle shown column =
    label [ class "menu-item" ]
        [ input [ type_ "checkbox", checked (List.member column shown), onClick (ToggleColumn column) ] []
        , text (ProjectTable.columnLabel column)
        ]


noticeView : State -> Html Msg
noticeView state =
    case state.notice of
        Nothing ->
            text ""

        Just (Note banner) ->
            Ui.bannerView banner

        Just (ArchivedNote project message) ->
            div [ class "banner success flex flex-wrap items-center justify-between gap-3", attribute "role" "status" ]
                [ span [] [ text message ]
                , button [ class "btn ghost py-1 px-3", type_ "button", disabled state.busy, onClick (Restore project) ] [ text "Undo" ]
                ]


gridSection : State -> Html Msg
gridSection state =
    let
        rows =
            visibleProjects state
    in
    section [ class "stack-tight" ]
        [ if List.isEmpty rows then
            Ui.emptyState True (emptyLabel state)

          else
            div [ class "grid-scroll" ] [ ProjectTable.gridView (gridConfig state) rows ]
        , gridFooter state rows
        ]


emptyLabel : State -> String
emptyLabel state =
    if List.isEmpty state.projects then
        "No projects yet."

    else
        "No projects match the current filters."


gridConfig : State -> ProjectTable.GridConfig Msg
gridConfig state =
    { columns = state.columns
    , sort = state.sort
    , tree = state.tree
    , collapsed = state.collapsed
    , now = state.now
    , onSort = SortBy
    , onToggle = ToggleCollapsed
    , rowActions = rowActions state
    }


{-| Archive needs no confirm step: the banner it raises offers Undo. -}
rowActions : State -> Project -> List (Html Msg)
rowActions state p =
    [ button
        [ class "btn ghost icon-btn"
        , type_ "button"
        , attribute "aria-label" ("Archive " ++ p.id)
        , attribute "title" "Archive project"
        , disabled state.busy
        , onClick (ArchiveProject p.id)
        ]
        [ Ui.icon "archive" ]
    , div [ class "row-menu" ]
        [ button
            [ class "btn ghost icon-btn menu-toggle"
            , type_ "button"
            , attribute "aria-label" ("Actions for " ++ p.id)
            , attribute "aria-expanded" (boolAttr (state.menuOpen == Just p.id))
            , onClick (ToggleMenu p.id)
            ]
            [ Ui.icon "dots" ]
        , if state.menuOpen == Just p.id then
            div [ class "menu-pop" ]
                [ Html.a [ class "menu-item", href (ProjectTable.projectHref p.id) ] [ text "Open project" ]
                , Html.a [ class "menu-item", href (editHref p.id) ] [ text "Edit project" ]
                ]

          else
            text ""
        ]
    ]


editHref : String -> String
editHref projectId =
    "/new-project.html?project=" ++ Url.percentEncode projectId


gridFooter : State -> List Project -> Html Msg
gridFooter state rows =
    div [ class "grid-footer" ]
        [ span []
            [ text
                (plural (List.length rows) "project"
                    ++ " · "
                    ++ plural (List.sum (List.map .openTasks rows)) "open task"
                )
            ]
        , if List.member ProjectTable.Open state.columns then
            span [ class "flex gap-3" ]
                [ legend "open-next" "Next", legend "open-waiting" "Waiting", legend "open-someday" "Someday" ]

          else
            text ""
        ]


legend : String -> String -> Html Msg
legend swatch label =
    span [ class "inline-flex items-center gap-1" ]
        [ span [ class ("legend-swatch " ++ swatch), attribute "aria-hidden" "true" ] [], text label ]


archivedView : State -> Html Msg
archivedView state =
    let
        rows =
            visibleArchived state
    in
    if List.isEmpty rows then
        Ui.emptyState True
            (if List.isEmpty state.archived then
                "Nothing archived. Use the box icon on a row to archive a project."

             else
                "No archived projects match the search."
            )

    else
        table [ class "task-table archived-table" ]
            [ Html.Keyed.node "tbody" [] (List.map (\a -> ( a.project, archivedRow state.busy a )) rows) ]


archivedRow : Bool -> ArchivedProject -> Html Msg
archivedRow busy archived =
    tr [ class "archived-row" ]
        [ td [ class "c-desc" ]
            [ div [ class "desc-line" ] [ span [ class "desc font-semibold" ] [ text archived.project ] ] ]
        , td [ class "c-meta text-fg-2" ] [ text (plural archived.count "archived item") ]
        , td [ class "c-actions" ]
            [ div [ class "actions" ]
                [ button
                    [ class "btn ghost"
                    , type_ "button"
                    , attribute "aria-label" ("Restore " ++ archived.project)
                    , disabled busy
                    , onClick (Restore archived.project)
                    ]
                    [ text "Restore" ]
                ]
            ]
        ]


boolAttr : Bool -> String
boolAttr b =
    if b then
        "true"

    else
        "false"


subscriptions : Model -> Sub Msg
subscriptions model =
    case model of
        Loaded state ->
            if state.columnsOpen || state.menuOpen /= Nothing then
                Ui.closeOnOutside "row-menu" CloseMenus

            else
                Sub.none

        _ ->
            Sub.none


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = subscriptions
        }
