-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Today exposing (main)

{-| The Today page: three count tiles (inbox / ready / overdue) over two panels,
"Ready in the default context" and "Overdue".

Both panels render the shared `CatalogTable` — the same rows, row menu and inline
forms as the dashboard — over `GET /api/v1/today`, which returns those two lists
already decorated (the selection rules are `server/gtd/select.mjs`, shared with
the record endpoint `GET /api/v1/tasks/today`). A write in either panel refetches
the whole page, counts included, as it always did.

Each panel keeps its **own** `CatalogTable.Model`, because the two lists are not
disjoint: a `next` task past its due date is both ready and overdue, so it
renders in both panels. The table's row state is keyed by uuid, so one shared
model would open that task's menu (and its inline forms) in both panels at once.
Per-panel state is also what the pre-catalog card version did — one `TaskList`
per panel.

They do share one `Filters`, so search/project/tag/sort narrow both lists at
once, and a write in either panel refetches the page for both.

-}

import Api
import Browser
import Catalog
import CatalogTable
import Html exposing (Html, article, div, header, section, span, strong, text)
import Html.Attributes exposing (class)
import Http
import Json.Decode as D
import Ui



-- MODEL


type alias TodayData =
    { inboxCount : Int
    , ready : List Catalog.Task
    , overdue : List Catalog.Task
    }


{-| Which panel a row action came from — the two panels hold separate table
state (see the module doc), so every table message carries its origin. -}
type Panel
    = ReadyPanel
    | OverduePanel


type alias State =
    { data : TodayData
    , filters : CatalogTable.Filters
    , readyTable : CatalogTable.Model
    , overdueTable : CatalogTable.Model
    }


{-| Read/replace one panel's table state, so the update and view paths name the
panel once instead of branching on it repeatedly. -}
tableOf : Panel -> State -> CatalogTable.Model
tableOf panel state =
    case panel of
        ReadyPanel ->
            state.readyTable

        OverduePanel ->
            state.overdueTable


setTable : Panel -> CatalogTable.Model -> State -> State
setTable panel table state =
    case panel of
        ReadyPanel ->
            { state | readyTable = table }

        OverduePanel ->
            { state | overdueTable = table }


type Model
    = Loading
    | Failed String
    | Loaded State


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, fetchToday )



-- UPDATE


type Msg
    = GotToday (Result Http.Error TodayData)
    | SetProject String
    | SetTag String
    | SetSort String
    | SetQuery String
    | ResetFilters
    | TableMsg Panel CatalogTable.Msg


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotToday (Ok data), Loaded state ) ->
            ( Loaded
                { state
                    | data = data
                    , readyTable = CatalogTable.settle state.readyTable
                    , overdueTable = CatalogTable.settle state.overdueTable
                }
            , Cmd.none
            )

        ( GotToday (Ok data), _ ) ->
            ( Loaded
                { data = data
                , filters = CatalogTable.defaultFilters
                , readyTable = CatalogTable.init
                , overdueTable = CatalogTable.init
                }
            , Cmd.none
            )

        ( GotToday (Err err), Loaded state ) ->
            ( Loaded (withBanner state (Api.httpErrorLabel err)), Cmd.none )

        ( GotToday (Err err), _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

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

        TableMsg panel sub ->
            let
                ( table, cmd, out ) =
                    CatalogTable.update sub (tableOf panel state)
            in
            ( Loaded (setTable panel table state)
            , Cmd.batch
                [ Cmd.map (TableMsg panel) cmd
                , if out == CatalogTable.Reload then
                    fetchToday

                  else
                    Cmd.none
                ]
            )

        GotToday _ ->
            ( Loaded state, Cmd.none )


{-| A failed refetch is page-level, not panel-level: it clears the busy row in
both panels and raises one banner, carried on the ready table since that is the
one the view renders the page banner from. -}
withBanner : State -> String -> State
withBanner state message =
    let
        ready =
            state.readyTable

        overdue =
            state.overdueTable
    in
    { state
        | readyTable = { ready | busyId = Nothing, banner = Just (Ui.warn message) }
        , overdueTable = { overdue | busyId = Nothing }
    }


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw



-- HTTP


fetchToday : Cmd Msg
fetchToday =
    Http.get { url = "/api/v1/today", expect = Http.expectJson GotToday todayDecoder }


todayDecoder : D.Decoder TodayData
todayDecoder =
    D.map3 TodayData
        (D.field "inboxCount" D.int)
        (D.field "ready" (D.list Catalog.taskDecoder))
        (D.field "overdue" (D.list Catalog.taskDecoder))



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading ->
            div [ class "toolbar" ] [ strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            let
                everyRow =
                    state.data.ready ++ state.data.overdue

                opts =
                    Catalog.projectOptions everyRow

                tags =
                    Catalog.tagOptions everyRow
            in
            div [ class "stack" ]
                [ case pageBanner state of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        Ui.hiddenBannerView
                , viewCounts state.data
                , div [ class "flex flex-wrap items-end justify-end gap-4 mb-5 border-b border-rule" ]
                    [ CatalogTable.filterControls filterMsgs state.filters opts tags ]
                , section [ class "stack" ]
                    [ viewPanel state ReadyPanel opts tags "Ready in the default context" state.data.ready
                    , viewPanel state OverduePanel opts tags "Overdue" state.data.overdue
                    ]
                ]


{-| One banner for the page: either panel's write can raise one, and only one is
shown (a second failure while the first is up would be the same message). -}
pageBanner : State -> Maybe Ui.Banner
pageBanner state =
    case state.readyTable.banner of
        Just b ->
            Just b

        Nothing ->
            state.overdueTable.banner


viewCounts : TodayData -> Html Msg
viewCounts data =
    section [ class "grid gap-4 grid-cols-[repeat(auto-fit,minmax(180px,1fr))]" ]
        [ countTile "Inbox" data.inboxCount
        , countTile "Ready" (List.length data.ready)
        , countTile "Overdue" (List.length data.overdue)
        ]


countTile : String -> Int -> Html Msg
countTile label count =
    article [ class "p-5 border border-rule rounded-2 bg-bg" ]
        [ Html.p [ class "text-muted text-label font-semibold tracking-label leading-label mb-2 uppercase" ] [ text label ]
        , strong [ class "block mt-2 text-strong text-title leading-heading" ] [ text (String.fromInt count) ]
        ]


viewPanel : State -> Panel -> Catalog.ProjectOpts -> List String -> String -> List Catalog.Task -> Html Msg
viewPanel state panel opts tags title source =
    let
        rows =
            CatalogTable.selectRows state.filters opts tags source
    in
    div [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text title ] ]
        , div [ class "body list" ]
            [ if List.isEmpty rows then
                div [ class "tab-empty" ] [ text "Nothing to show here." ]

              else
                Html.map (TableMsg panel)
                    (CatalogTable.tableView
                        { rowOpts = CatalogTable.defaultRowOpts, extraMenuItems = CatalogTable.noExtras }
                        (tableOf panel state)
                        rows
                    )
            ]
        ]


filterMsgs : CatalogTable.FilterMsgs Msg
filterMsgs =
    { setQuery = SetQuery
    , setProject = SetProject
    , setTag = SetTag
    , setSort = SetSort
    , reset = ResetFilters
    }


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> subscriptions
        }


{-| Both panels listen on the inbound clipboard port. Only the panel whose row
is mid-copy reacts (CatalogTable ignores a uuid that isn't its active copy), so
the duplicate delivery is harmless and a copy in either panel gets its feedback. -}
subscriptions : Sub Msg
subscriptions =
    Sub.batch
        [ Sub.map (TableMsg ReadyPanel) CatalogTable.subscriptions
        , Sub.map (TableMsg OverduePanel) CatalogTable.subscriptions
        ]
