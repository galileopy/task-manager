-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

port module Dashboard exposing (main)

{-| The homepage: one filterable catalog of every pending task, plus the pinned
in-progress section.

`GET /api/v1/dashboard` returns a **pre-built view model** (buildViewModel on the
server), not raw Taskwarrior tasks: each row already carries a computed
`cardClass`, a `pills` list (structured `{cls,text}`, safe to render as normal
Elm nodes), and `metaBits`/`annotations` — small fragments of **already-escaped
HTML** rendered through the `<inner-html>` custom element (see `Catalog.rawHtml`
and dashboard.html).

This module owns only what is the *dashboard's*: the payload fetch, the state
chips with their per-chip filters, and the in-progress section. The table itself
— rows, row actions, popover menu, inline forms, clipboard port, filter toolbar —
is `CatalogTable`, shared with every other list page; the row shape and the pure
filter/sort machinery under it are `Catalog`, shared with the read-only Done
page.

**Projects are scoped once for the whole page; the rest is per chip.** The
project scope (`ProjectScope`: Only / Hide per project, subprojects included)
narrows every bucket and every chip count at once, and offers every project in
any bucket. Tag, sort and search are per chip (`View.filters`, a
`Dict chip Filters`): switching chips only moves the active chip, so returning
to a chip restores what was left there. The tag dropdown offers only what
exists in the *current* bucket; a tag that no longer matches is treated as
"All" at render time (`Catalog.effectiveTag`). "Reset" clears the active chip
back to defaults; "Show all" clears the scope. Nothing is persisted — no
querystring, no storage — so a refresh opens on the default chip with every
filter cleared, by design.

**The list is paged** — 5 / 10 / 50 / all rows, 5 by default. The size is one
choice for the whole dashboard and the one thing here that survives a refresh:
the host page hands the stored choice in as a flag and keeps each new one
through the `savePageSize` port (localStorage). A stored value that is not one
of the sizes reads as the default. The open page is per chip and in-memory, and
any change to what the list holds — a filter, the sort, the search, Reset —
goes back to page one.

**Sorted by rank (the default), each row can be moved up or down.** The move
shows at once: the table hands back `Reordered`, and the chip's rows are
renumbered locally (`CatalogTable.movedRanks`) while the write is in flight; the
reload after it brings the stored ranks. The neighbours a move is relative to
come from the whole filtered list, not the open page, so a row at the top of a
page moves onto the page before.

-}

import Api
import Browser
import Catalog
import CatalogTable
import Dict exposing (Dict)
import Html exposing (Html, button, div, h2, section, span, table, text)
import Html.Attributes exposing (class, type_)
import Html.Events exposing (onClick)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import ProjectScope exposing (ProjectScope)
import Ui



-- MODEL


{-| One catalog row, as `GET /api/v1/dashboard` returns it. -}
type alias DashTask =
    Catalog.Task


type alias InProgress =
    { count : Int, tasks : List DashTask }


type alias Payload =
    { dateStr : String
    , inProgress : InProgress
    , states : Dict String (List DashTask)
    , counts : Dict String Int
    }


{-| One chip's filters. The state chip itself lives in `View.state`; everything
here is per-chip (see `View`). -}
type alias Filters =
    CatalogTable.Filters


{-| The catalog's filter state: the page-wide project scope, which chip is
active, plus a per-chip filter map. Switching chips only moves `state`; each chip keeps its own `Filters`, so
returning to a chip restores exactly what was left there. The map is in-memory
only — nothing survives a refresh (no querystring, no storage), by design. An
untouched chip has no entry and reads back as `CatalogTable.defaultFilters`. -}
type alias View =
    { scope : ProjectScope
    , scopeOpen : Bool
    , state : String
    , filters : Dict String Filters
    , pageSize : CatalogTable.PageSize
    , pages : Dict String Int
    }


type alias State =
    { dateStr : String
    , inProgress : InProgress
    , states : Dict String (List DashTask)
    , counts : Dict String Int
    , view : View
    , table : CatalogTable.Model
    }


{-| `Loading` holds the page size from the flags until the first payload. -}
type Model
    = Loading CatalogTable.PageSize
    | Failed String
    | Loaded State


{-| The flags carry `pageSize`: the stored choice, or null when there is none
(or storage is unavailable). Anything unreadable falls back to the default.
-}
init : D.Value -> ( Model, Cmd Msg )
init flags =
    ( Loading (storedPageSize flags), fetchDashboard )


storedPageSize : D.Value -> CatalogTable.PageSize
storedPageSize flags =
    D.decodeValue (D.field "pageSize" D.string) flags
        |> Result.toMaybe
        |> Maybe.andThen CatalogTable.pageSizeFromKey
        |> Maybe.withDefault CatalogTable.defaultPageSize


{-| Keep the page size across visits; the host page writes it to localStorage. -}
port savePageSize : String -> Cmd msg


initialView : CatalogTable.PageSize -> View
initialView pageSize =
    { scope = ProjectScope.empty, scopeOpen = False, state = defaultState, filters = Dict.empty, pageSize = pageSize, pages = Dict.empty }


{-| The filters in force for the active chip; an untouched chip is at defaults. -}
activeFilters : View -> Filters
activeFilters v =
    Dict.get v.state v.filters |> Maybe.withDefault CatalogTable.defaultFilters


activePager : View -> CatalogTable.Pager
activePager v =
    { size = v.pageSize, page = Dict.get v.state v.pages |> Maybe.withDefault 0 }



-- CONSTANTS


{-| The real server buckets — the keys present in the `states` Dict. Used to
build the project/tag options and to concatenate for the "all" view.

`tickler` is the deferred set: those tasks are NOT `pending` in Taskwarrior (a
future `wait` moves them to its own `waiting` status), so they appear in no other
bucket and the server exports them separately. -}
states : List String
states =
    [ "inbox", "next", "waiting", "someday", "tickler" ]


allState : String
allState =
    "all"


{-| The chip bar: the buckets, then "All" last (the rarely-used escape
hatch that drops the bucket restriction so search ranges over everything). -}
chipStates : List String
chipStates =
    states ++ [ allState ]


stateLabel : String -> String
stateLabel s =
    case s of
        "next" ->
            "Next"

        "inbox" ->
            "Inbox"

        "waiting" ->
            "Waiting"

        "someday" ->
            "Someday"

        "tickler" ->
            "Tickler"

        "all" ->
            "All"

        _ ->
            s


defaultState : String
defaultState =
    "next"



-- UPDATE


type Msg
    = GotModel (Result Http.Error Payload)
    | Reloaded (Result Http.Error Payload)
    | SetState String
    | ToggleOnly String
    | ToggleHidden String
    | ClearScope
    | SetScopeOpen Bool
    | SetTag String
    | SetSort String
    | SetQuery String
    | ResetFilters
    | SetPageSize CatalogTable.PageSize
    | SetPage Int
    | TableMsg CatalogTable.Msg


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotModel (Ok payload), Loading pageSize ) ->
            ( Loaded (freshState pageSize payload), Cmd.none )

        ( GotModel (Err err), Loading _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( Reloaded (Ok payload), Loaded state ) ->
            ( Loaded
                { state
                    | dateStr = payload.dateStr
                    , inProgress = payload.inProgress
                    , states = payload.states
                    , counts = payload.counts
                    , table = CatalogTable.settle state.table
                }
            , Cmd.none
            )

        ( Reloaded (Err err), Loaded state ) ->
            ( Loaded (tableBanner state (Api.httpErrorLabel err)), Cmd.none )

        ( _, Loaded state ) ->
            updateLoaded msg state

        _ ->
            ( model, Cmd.none )


freshState : CatalogTable.PageSize -> Payload -> State
freshState pageSize payload =
    { dateStr = payload.dateStr
    , inProgress = payload.inProgress
    , states = payload.states
    , counts = payload.counts
    , view = initialView pageSize
    , table = CatalogTable.init
    }


updateLoaded : Msg -> State -> ( Model, Cmd Msg )
updateLoaded msg state =
    case msg of
        SetState s ->
            ( Loaded (mapView (\v -> { v | state = s }) state), Cmd.none )

        ToggleOnly project ->
            ( Loaded (mapScope (ProjectScope.toggleOnly project) state), Cmd.none )

        ToggleHidden project ->
            ( Loaded (mapScope (ProjectScope.toggleHidden project) state), Cmd.none )

        ClearScope ->
            ( Loaded (mapScope (always ProjectScope.empty) state), Cmd.none )

        SetScopeOpen open ->
            ( Loaded (mapView (\v -> { v | scopeOpen = open }) state), Cmd.none )

        SetTag raw ->
            ( Loaded (mapFilters (\f -> { f | tag = nonEmpty raw }) state), Cmd.none )

        SetSort raw ->
            ( Loaded (mapFilters (\f -> { f | sort = raw }) state), Cmd.none )

        SetQuery raw ->
            ( Loaded (mapFilters (\f -> { f | query = raw }) state), Cmd.none )

        ResetFilters ->
            ( Loaded (resetFilters state), Cmd.none )

        SetPageSize size ->
            -- Every chip's open page means something else at a new size, so all
            -- of them start over.
            ( Loaded (mapView (\v -> { v | pageSize = size, pages = Dict.empty }) state)
            , savePageSize (CatalogTable.pageSizeKey size)
            )

        SetPage page ->
            ( Loaded (mapView (\v -> { v | pages = Dict.insert v.state page v.pages }) state), Cmd.none )

        TableMsg sub ->
            let
                ( tableModel, cmd, out ) =
                    CatalogTable.update sub state.table

                next =
                    { state | table = tableModel }
            in
            case out of
                CatalogTable.Reload ->
                    ( Loaded next, Cmd.batch [ Cmd.map TableMsg cmd, reload ] )

                CatalogTable.Reordered uuid placement ->
                    ( Loaded (showMove uuid placement next), Cmd.map TableMsg cmd )

                _ ->
                    ( Loaded next, Cmd.map TableMsg cmd )

        GotModel _ ->
            ( Loaded state, Cmd.none )

        Reloaded _ ->
            ( Loaded state, Cmd.none )


{-| Apply a view-record patch. -}
mapView : (View -> View) -> State -> State
mapView f state =
    { state | view = f state.view }


{-| Update the active chip's filters in place, seeding from the defaults for a
chip touched for the first time. The list changes with them, so the chip goes
back to its first page. -}
mapFilters : (Filters -> Filters) -> State -> State
mapFilters f state =
    state
        |> mapView (\v -> { v | filters = Dict.insert v.state (f (activeFilters v)) v.filters })
        |> toFirstPage


{-| Change the project scope. It narrows every chip's list, so every chip goes
back to its first page. -}
mapScope : (ProjectScope -> ProjectScope) -> State -> State
mapScope f =
    mapView (\v -> { v | scope = f v.scope, pages = Dict.empty })


toFirstPage : State -> State
toFirstPage =
    mapView (\v -> { v | pages = Dict.remove v.state v.pages })


{-| Drop the active chip's filters; it reads back as the defaults (All project /
All tag / empty search / default sort), on its first page. -}
resetFilters : State -> State
resetFilters state =
    state
        |> mapView (\v -> { v | filters = Dict.remove v.state v.filters })
        |> toFirstPage


{-| Show a move before the server answers: renumber the active chip's list into
its new order, wherever its rows sit in the buckets. -}
showMove : String -> CatalogTable.Placement -> State -> State
showMove uuid placement state =
    let
        renumber =
            CatalogTable.movedRanks uuid placement (catalogRows state)
    in
    { state | states = Dict.map (\_ rows -> List.map renumber rows) state.states }


{-| Surface a failed refetch where the table's own write failures already show. -}
tableBanner : State -> String -> State
tableBanner state message =
    let
        t =
            state.table
    in
    { state | table = { t | busyId = Nothing, banner = Just (Ui.warn message) } }


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw



-- HTTP


fetchDashboard : Cmd Msg
fetchDashboard =
    Http.get { url = "/api/v1/dashboard", expect = Http.expectJson GotModel payloadDecoder }


reload : Cmd Msg
reload =
    Http.get { url = "/api/v1/dashboard", expect = Http.expectJson Reloaded payloadDecoder }



-- DECODERS


inProgressDecoder : D.Decoder InProgress
inProgressDecoder =
    D.map2 InProgress
        (D.field "count" D.int)
        (D.field "tasks" (D.list Catalog.taskDecoder))


payloadDecoder : D.Decoder Payload
payloadDecoder =
    D.succeed Payload
        |> required "dateStr" D.string
        |> required "inProgress" inProgressDecoder
        |> required "states" (D.dict (D.list Catalog.taskDecoder))
        |> required "counts" (D.dict D.int)



-- BUCKET SELECTION (the rest of the filtering is CatalogTable's)


{-| The row source for a chip, inside the project scope: the "all" chip unions
every bucket (buckets are disjoint by construction on the server), any other
chip is its own bucket. -}
rowsForState : ProjectScope -> String -> Dict String (List DashTask) -> List DashTask
rowsForState scope s byState =
    bucketRows s byState |> List.filter (ProjectScope.matches scope)


bucketRows : String -> Dict String (List DashTask) -> List DashTask
bucketRows s byState =
    if s == allState then
        List.concatMap (\k -> Dict.get k byState |> Maybe.withDefault []) states

    else
        Dict.get s byState |> Maybe.withDefault []


{-| The projects the scope offers: every one present in any bucket, whatever
the scope already hides, so a hidden project can be brought back. -}
scopeOptions : State -> Catalog.ProjectOpts
scopeOptions state =
    Catalog.projectOptions (bucketRows allState state.states)


{-| Per-chip counts for the state chips: each chip is counted under *its own*
filters against its own bucket (with its own project/tag options for the
stale→All fallback), so a chip badge reflects what that chip would show when
selected, not the unfiltered store total. -}
filteredCounts : State -> Dict String Int
filteredCounts state =
    List.foldl
        (\s acc ->
            let
                rows =
                    rowsForState state.view.scope s state.states

                v =
                    state.view
            in
            rows
                |> Catalog.applyFilters (activeFilters { v | state = s })
                    (Catalog.projectOptions rows)
                    (Catalog.tagOptions rows)
                |> List.length
                |> (\n -> Dict.insert s n acc)
        )
        Dict.empty
        chipStates



{-| The active chip's list as the catalog shows it: its bucket, filtered and
sorted — every page of it. -}
catalogRows : State -> List DashTask
catalogRows state =
    let
        rows =
            rowsForState state.view.scope state.view.state state.states
    in
    CatalogTable.selectRows (activeFilters state.view)
        (Catalog.projectOptions rows)
        (Catalog.tagOptions rows)
        rows



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading _ ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            let
                -- The tag dropdown offers only what exists in the current
                -- bucket (per-chip), not every bucket unioned.
                tags =
                    Catalog.tagOptions (rowsForState state.view.scope state.view.state state.states)

                -- Active tasks are only ever shown here (never in a bucket), so
                -- search narrows this pinned section directly — the project scope
                -- and tag keep their existing behaviour of not scoping in-progress.
                activeRows =
                    Catalog.filterByQuery (activeFilters state.view).query state.inProgress.tasks
            in
            div [ class "stack" ]
                [ Html.p [ class "text-fg-2" ] [ text state.dateStr ]
                , case state.table.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        Ui.hiddenBannerView
                , if List.isEmpty activeRows then
                    text ""

                  else
                    inProgressSection state activeRows
                , listSection state tags
                ]


inProgressSection : State -> List DashTask -> Html Msg
inProgressSection state tasks =
    section []
        [ h2 [] [ text "In progress ", span [ class "count" ] [ text (String.fromInt (List.length tasks)) ] ]
        , table [ class "task-table" ]
            [ Html.map TableMsg
                (Catalog.keyedRows
                    (CatalogTable.rowView (tableConfig { showNext = False, hideSomeday = False }) state.table)
                    tasks
                )
            ]
        ]


tableConfig : CatalogTable.RowOpts -> CatalogTable.Config
tableConfig rowOpts =
    { rowOpts = rowOpts, extraMenuItems = CatalogTable.noExtras }


listSection : State -> List String -> Html Msg
listSection state tags =
    let
        af =
            activeFilters state.view

        rows =
            catalogRows state

        pager =
            activePager state.view

        shown =
            CatalogTable.pageSlice pager rows

        rowOpts =
            { showNext = state.view.state /= "next"
            , hideSomeday = state.view.state == "someday"
            }

        filterLabel =
            [ if ProjectScope.isActive state.view.scope then
                "in " ++ ProjectScope.label state.view.scope

              else
                ""
            -- No project options: a chip carries no project filter of its own.
            , Catalog.filterLabel af (Catalog.projectOptions []) tags
            ]
                |> List.filter ((/=) "")
                |> String.join ", "

        stateNoun =
            if state.view.state == allState then
                "tasks"

            else
                stateLabel state.view.state ++ " tasks"

        body =
            if List.isEmpty rows then
                div [ class "tab-empty" ]
                    [ text
                        ("No "
                            ++ stateNoun
                            ++ (if filterLabel == "" then
                                    ""

                                else
                                    " " ++ filterLabel
                               )
                            ++ "."
                        )
                    ]

            else if CatalogTable.sortsByRank af then
                Html.map TableMsg (CatalogTable.rankedTableView (tableConfig rowOpts) state.table rows shown)

            else
                Html.map TableMsg (CatalogTable.tableView (tableConfig rowOpts) state.table shown)
    in
    section []
        [ h2 [] [ text "Catalog" ]
        , div [ class "flex flex-wrap items-end justify-between gap-4 mb-5 border-b border-rule" ]
            [ filterBar state.view (filteredCounts state)
            , CatalogTable.filterControlsWith
                (ProjectScope.control scopeMsgs state.view.scopeOpen state.view.scope (scopeOptions state) (bucketRows state.view.state state.states))
                filterMsgs
                af
                tags
            ]
        , body
        , if List.isEmpty rows then
            text ""

          else
            CatalogTable.pagerControls pagerMsgs pager (List.length rows)
        ]


pagerMsgs : CatalogTable.PagerMsgs Msg
pagerMsgs =
    { setSize = SetPageSize, setPage = SetPage }


scopeMsgs : ProjectScope.Msgs Msg
scopeMsgs =
    { toggleOnly = ToggleOnly, toggleHidden = ToggleHidden, clear = ClearScope, setOpen = SetScopeOpen }


filterMsgs : { setQuery : String -> Msg, setTag : String -> Msg, setSort : String -> Msg, reset : Msg }
filterMsgs =
    { setQuery = SetQuery
    , setTag = SetTag
    , setSort = SetSort
    , reset = ResetFilters
    }


filterBar : View -> Dict String Int -> Html Msg
filterBar v counts =
    div [ class "flex gap-1" ]
        (List.map (stateChip v counts) chipStates)


stateChip : View -> Dict String Int -> String -> Html Msg
stateChip v counts s =
    button
        [ class
            ("tab-btn"
                ++ (if s == v.state then
                        " active"

                    else
                        ""
                   )
            )
        , type_ "button"
        , onClick (SetState s)
        ]
        [ text (stateLabel s ++ " ")
        , span [ class "count" ] [ text (String.fromInt (Dict.get s counts |> Maybe.withDefault 0)) ]
        ]



-- MAIN


main : Program D.Value Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = subscriptions
        }


subscriptions : Model -> Sub Msg
subscriptions model =
    Sub.batch
        [ Sub.map TableMsg CatalogTable.subscriptions
        , case model of
            Loaded state ->
                if state.view.scopeOpen then
                    ProjectScope.closeOn (SetScopeOpen False)

                else
                    Sub.none

            _ ->
                Sub.none
        ]
