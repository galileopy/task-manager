-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

port module WeeklyReview exposing (main)

{-| The weekly review: a two-tab wizard over `GET /api/v1/review/weekly` —
"Get Clear" (inbox count + aging inbox) and "Get Current" (stuck projects, aging
waiting/someday, projects overdue for review). Tab switching is pure client-side
state; the report is fetched once.

**The aging lists are writable.** They render the shared `CatalogTable`, so a
reviewer can process an item where they find it (Next / Someday / Waiting… /
Tickler… / Note… / Done / Drop) instead of noting it and going elsewhere. Every
landed write refetches the report, which is also what drops the processed row out
of the list it was flagged in. That is why the page reads the *decorated* view
model `/api/v1/review/weekly` rather than the record route
`/api/v1/reviews/weekly` beside it — the table needs decorated rows.

The three aging lists share **one** `CatalogTable.Model`: they are disjoint (a
task sits in exactly one GTD bucket), so no task can render in two of them and
the row state's uuid key can't collide — unlike Today's two overlapping panels,
which need one model each.

The project panels render the shared `ProjectTable` with one row action, "Mark
reviewed" (PATCH `markReviewedNow`). Neither table carries a filter toolbar
here: each panel is already a narrow, flagged selection, and six toolbars over
six short lists would be noise. The Projects page, whose one list is the whole
project set, does show ProjectTable's toolbar.

**localStorage adaptation** (flags-in / port-out): the saved wizard step is read
by the host page before `Elm.init` and passed as `flags.initialStep`; `setStep`
fires on every tab switch for the host to write back. See the
`<script type="module">` block in `weekly-review.html`, which also defines the
`<inner-html>` element and the `copyUuid`/`copyDone` pair every CatalogTable
host page needs.

-}

import Api
import Browser
import Catalog
import CatalogTable
import Html exposing (Html, button, div, header, p, section, span, text)
import Html.Attributes exposing (class)
import Html.Events exposing (onClick)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Json.Encode as E
import ProjectTable
import Ui



-- PORTS


port setStep : String -> Cmd msg



-- MODEL


stepClear : String
stepClear =
    "clear"


stepCurrent : String
stepCurrent =
    "current"


type alias Report =
    { inboxCount : Int
    , agingInbox : List Catalog.Task
    , agingWaiting : List Catalog.Task
    , agingSomeday : List Catalog.Task
    , stuckProjects : List ProjectTable.Project
    , overdueProjects : List ProjectTable.Project
    }


type alias State =
    { step : String
    , report : Report
    , table : CatalogTable.Model
    }


type Model
    = Loading String
    | Failed String
    | Loaded State


type alias Flags =
    { initialStep : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    ( Loading flags.initialStep, fetchReport GotReport )



-- UPDATE


type Msg
    = GotReport (Result Http.Error Report)
    | Reloaded (Result Http.Error Report)
    | SetStep String
    | MarkReviewed String
    | MarkedReviewed (Result Http.Error ())
    | TableMsg CatalogTable.Msg


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotReport (Ok report), Loading step ) ->
            ( Loaded { step = step, report = report, table = CatalogTable.init }, Cmd.none )

        ( GotReport (Err err), Loading _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( SetStep step, Loaded state ) ->
            ( Loaded { state | step = step }, setStep step )

        ( MarkReviewed projectId, Loaded _ ) ->
            ( model, markReviewed projectId )

        ( MarkedReviewed (Ok ()), Loaded _ ) ->
            ( model, fetchReport Reloaded )

        ( MarkedReviewed (Err err), Loaded state ) ->
            ( Loaded (withBanner state (Api.httpErrorLabel err)), Cmd.none )

        -- A landed row write leaves the report stale in two ways at once: the
        -- processed task usually leaves its aging list, and a project may stop
        -- being stuck. Refetching the whole report is what settles both.
        ( TableMsg sub, Loaded state ) ->
            let
                ( table, cmd, out ) =
                    CatalogTable.update sub state.table
            in
            ( Loaded { state | table = table }
            , Cmd.batch
                [ Cmd.map TableMsg cmd
                , if out == CatalogTable.Reload then
                    fetchReport Reloaded

                  else
                    Cmd.none
                ]
            )

        ( Reloaded (Ok report), Loaded state ) ->
            ( Loaded { state | report = report, table = CatalogTable.settle state.table }, Cmd.none )

        ( Reloaded (Err err), Loaded state ) ->
            ( Loaded (withBanner state (Api.httpErrorLabel err)), Cmd.none )

        _ ->
            ( model, Cmd.none )


{-| A failed write or refetch: release the busy row and raise the message on the
one banner this page shows. -}
withBanner : State -> String -> State
withBanner state message =
    let
        table =
            state.table
    in
    { state | table = { table | busyId = Nothing, banner = Just (Ui.warn message) } }



-- HTTP


fetchReport : (Result Http.Error Report -> Msg) -> Cmd Msg
fetchReport toMsg =
    Api.getTasks toMsg reportDecoder "/api/v1/review/weekly"


markReviewed : String -> Cmd Msg
markReviewed projectId =
    Http.request
        { method = "PATCH"
        , headers = []
        , url = "/api/v1/projects/" ++ projectId
        , body = Http.jsonBody (E.object [ ( "markReviewedNow", E.bool True ) ])
        , expect = Http.expectWhatever MarkedReviewed
        , timeout = Nothing
        , tracker = Nothing
        }


reportDecoder : D.Decoder Report
reportDecoder =
    D.succeed Report
        |> required "inboxCount" D.int
        |> required "agingInbox" (D.list Catalog.taskDecoder)
        |> required "agingWaiting" (D.list Catalog.taskDecoder)
        |> required "agingSomeday" (D.list Catalog.taskDecoder)
        |> required "stuckProjects" (D.list ProjectTable.projectDecoder)
        |> required "overdueProjects" (D.list ProjectTable.projectDecoder)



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
                [ case state.table.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        Ui.hiddenBannerView
                , viewTabRow state.step
                , if state.step == stepClear then
                    viewClearStep state

                  else
                    viewCurrentStep state
                ]


viewTabRow : String -> Html Msg
viewTabRow step =
    div [ class "tab-row" ]
        [ tabButton step stepClear "Get Clear"
        , tabButton step stepCurrent "Get Current"
        ]


tabButton : String -> String -> String -> Html Msg
tabButton current step label =
    button
        [ class
            ("tab"
                ++ (if current == step then
                        " active"

                    else
                        ""
                   )
            )
        , Html.Attributes.type_ "button"
        , onClick (SetStep step)
        ]
        [ text label ]


viewClearStep : State -> Html Msg
viewClearStep state =
    section [ class "stack" ]
        [ div [ class "grid gap-4 grid-cols-[repeat(auto-fit,minmax(180px,1fr))]" ]
            [ Html.node "article"
                [ class "p-5 border border-rule rounded-2 bg-bg" ]
                [ p [ class "text-muted text-label font-semibold tracking-label leading-label mb-2 uppercase" ] [ text "Inbox to process" ]
                , Html.strong [ class "block mt-2 text-strong text-title leading-heading" ] [ text (String.fromInt state.report.inboxCount) ]
                ]
            ]
        , taskPanel state "Aging inbox" CatalogTable.defaultRowOpts state.report.agingInbox
        ]


viewCurrentStep : State -> Html Msg
viewCurrentStep state =
    section [ class "stack" ]
        [ projectPanel "Stuck projects" state.report.stuckProjects

        -- One panel per row, not a two-column grid: these hold full catalog
        -- tables now (five columns plus a row menu), and half-width columns
        -- squeezed the description cell to a few words per line.
        , taskPanel state "Aging waiting" CatalogTable.defaultRowOpts state.report.agingWaiting
        , taskPanel state "Aging someday" somedayRowOpts state.report.agingSomeday
        , projectPanel "Projects overdue for review" state.report.overdueProjects
        ]


{-| The someday list is already the someday bucket, so its rows drop the
"Someday" menu item — the same adjustment the Someday page makes. -}
somedayRowOpts : CatalogTable.RowOpts
somedayRowOpts =
    { showNext = True, hideSomeday = True }


taskPanel : State -> String -> CatalogTable.RowOpts -> List Catalog.Task -> Html Msg
taskPanel state title rowOpts rows =
    div [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text title ] ]
        , div [ class "body list" ]
            [ if List.isEmpty rows then
                Ui.emptyState True "Nothing flagged here."

              else
                Html.map TableMsg
                    (CatalogTable.tableView
                        { rowOpts = rowOpts, extraMenuItems = CatalogTable.noExtras }
                        state.table
                        rows
                    )
            ]
        ]


projectPanel : String -> List ProjectTable.Project -> Html Msg
projectPanel title projects =
    div [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text title ] ]
        , div [ class "body list" ]
            [ if List.isEmpty projects then
                Ui.emptyState True "Nothing flagged here."

              else
                ProjectTable.tableView projectTableConfig projects
            ]
        ]


{-| The review's project row action. "Open project" is the Projects page's; here
the reviewer's move is to close the cadence out. -}
projectTableConfig : ProjectTable.Config Msg
projectTableConfig =
    { rowActions = \p -> [ ProjectTable.buttonAction "Mark reviewed" (MarkReviewed p.id) ] }


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.map TableMsg CatalogTable.subscriptions
        }
