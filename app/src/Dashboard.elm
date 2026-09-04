-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Dashboard exposing (main)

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

**Filter state is per-chip and in-memory** (`View` = active chip + a
`Dict chip Filters`). Switching chips only moves the active chip; each chip keeps
its own project/tag/sort/search, so returning to a chip restores what was left
there. Nothing is persisted — no querystring, no storage — so a refresh opens on
the default chip with every filter cleared, by design. The project/tag dropdowns
offer only what exists in the *current* bucket (not every bucket unioned); a
filter that no longer matches any present value is treated as "All" at render
time (`Catalog.effectiveProject`/`effectiveTag`). "Reset" clears the active chip
back to defaults.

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


{-| The catalog's filter state: which chip is active, plus a per-chip filter
map. Switching chips only moves `state`; each chip keeps its own `Filters`, so
returning to a chip restores exactly what was left there. The map is in-memory
only — nothing survives a refresh (no querystring, no storage), by design. An
untouched chip has no entry and reads back as `CatalogTable.defaultFilters`. -}
type alias View =
    { state : String
    , filters : Dict String Filters
    }


type alias State =
    { dateStr : String
    , inProgress : InProgress
    , states : Dict String (List DashTask)
    , counts : Dict String Int
    , view : View
    , table : CatalogTable.Model
    }


type Model
    = Loading
    | Failed String
    | Loaded State


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, fetchDashboard )


initialView : View
initialView =
    { state = defaultState, filters = Dict.empty }


{-| The filters in force for the active chip; an untouched chip is at defaults. -}
activeFilters : View -> Filters
activeFilters v =
    Dict.get v.state v.filters |> Maybe.withDefault CatalogTable.defaultFilters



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
    | SetProject String
    | SetTag String
    | SetSort String
    | SetQuery String
    | ResetFilters
    | TableMsg CatalogTable.Msg


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotModel (Ok payload), Loading ) ->
            ( Loaded (freshState payload), Cmd.none )

        ( GotModel (Err err), Loading ) ->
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


freshState : Payload -> State
freshState payload =
    { dateStr = payload.dateStr
    , inProgress = payload.inProgress
    , states = payload.states
    , counts = payload.counts
    , view = initialView
    , table = CatalogTable.init
    }


updateLoaded : Msg -> State -> ( Model, Cmd Msg )
updateLoaded msg state =
    case msg of
        SetState s ->
            ( Loaded (mapView (\v -> { v | state = s }) state), Cmd.none )

        SetProject raw ->
            ( Loaded (mapFilters (\f -> { f | project = nonEmpty raw }) state), Cmd.none )

        SetTag raw ->
            ( Loaded (mapFilters (\f -> { f | tag = nonEmpty raw }) state), Cmd.none )

        SetSort raw ->
            ( Loaded (mapFilters (\f -> { f | sort = raw }) state), Cmd.none )

        SetQuery raw ->
            ( Loaded (mapFilters (\f -> { f | query = raw }) state), Cmd.none )

        ResetFilters ->
            -- Drop the active chip's entry; it reads back as the defaults
            -- (All project / All tag / empty search / default sort).
            ( Loaded (mapView (\v -> { v | filters = Dict.remove v.state v.filters }) state), Cmd.none )

        TableMsg sub ->
            let
                ( tableModel, cmd, out ) =
                    CatalogTable.update sub state.table
            in
            ( Loaded { state | table = tableModel }
            , Cmd.batch
                [ Cmd.map TableMsg cmd
                , if out == CatalogTable.Reload then
                    reload

                  else
                    Cmd.none
                ]
            )

        GotModel _ ->
            ( Loaded state, Cmd.none )

        Reloaded _ ->
            ( Loaded state, Cmd.none )


{-| Apply a view-record patch. -}
mapView : (View -> View) -> State -> State
mapView f state =
    { state | view = f state.view }


{-| Update the active chip's filters in place, seeding from the defaults for a
chip touched for the first time. -}
mapFilters : (Filters -> Filters) -> State -> State
mapFilters f state =
    mapView (\v -> { v | filters = Dict.insert v.state (f (activeFilters v)) v.filters }) state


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


{-| The row source for a chip: the "all" chip unions every bucket (buckets are
disjoint by construction on the server), any other chip is its own bucket. -}
rowsForState : String -> Dict String (List DashTask) -> List DashTask
rowsForState s byState =
    if s == allState then
        List.concatMap (\k -> Dict.get k byState |> Maybe.withDefault []) states

    else
        Dict.get s byState |> Maybe.withDefault []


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
                    rowsForState s state.states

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
                -- The dropdowns offer only what exists in the current bucket
                -- (per-chip), not every bucket unioned.
                bucketRows =
                    rowsForState state.view.state state.states

                opts =
                    Catalog.projectOptions bucketRows

                tags =
                    Catalog.tagOptions bucketRows

                -- Active tasks are only ever shown here (never in a bucket), so
                -- search narrows this pinned section directly — project/tag keep
                -- their existing behaviour of not scoping in-progress.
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
                , listSection state opts tags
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


listSection : State -> Catalog.ProjectOpts -> List String -> Html Msg
listSection state opts tags =
    let
        af =
            activeFilters state.view

        rows =
            CatalogTable.selectRows af opts tags (rowsForState state.view.state state.states)

        rowOpts =
            { showNext = state.view.state /= "next"
            , hideSomeday = state.view.state == "someday"
            }

        filterLabel =
            Catalog.filterLabel af opts tags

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

            else
                Html.map TableMsg (CatalogTable.tableView (tableConfig rowOpts) state.table rows)
    in
    section []
        [ h2 [] [ text "Catalog" ]
        , div [ class "flex flex-wrap items-end justify-between gap-4 mb-5 border-b border-rule" ]
            [ filterBar state.view (filteredCounts state)
            , CatalogTable.filterControls filterMsgs af opts tags
            ]
        , body
        ]


filterMsgs : CatalogTable.FilterMsgs Msg
filterMsgs =
    { setQuery = SetQuery
    , setProject = SetProject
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


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.map TableMsg CatalogTable.subscriptions
        }
