port module Dashboard exposing (main)

{-| Elm spike: port of app/views/dashboard.js — the homepage.

`GET /api/v1/dashboard` returns a **pre-built view model** (buildViewModel on
the server), not raw Taskwarrior tasks: each row already carries a computed
`cardClass`, a `pills` list (structured `{cls,text}`, safe to render as
normal Elm nodes), and `metaBits`/`annotations` — small fragments of
**already-escaped HTML** the JS version splices straight into `innerHTML`
(e.g. `metaBits` may contain `<span class="due today">due today</span>`, and
`annotations`/`notes` carry server-rendered inline markdown — links, bold,
italic, code — e.g. `<a href="...">ABC-3311</a>`). This view model shape
has none of `Api.Task`'s fields (no context/energy/waitingOn/notes — the
per-row facts are pre-rendered into those two string lists instead), so it
does not fit `TaskList`'s `Config` (built around `Api.Task` + the
context/energy/time/waiting/defer meta convention) — this page keeps its own
small row type and view instead. `Ui.actionButton` (the busy-disable pattern)
and `Ui.warn`/`Ui.bannerView` are still reused directly. The row shape itself,
the filter/sort/search machinery and the row cells live in `Catalog`, shared
with the Done page (`Done.elm`); what stays here is the state-chip buckets, the
row actions, and the inline note/tickler/waiting forms.

To reproduce the "splice trusted HTML" behavior, `metaBits`/`annotations` are
rendered through the `<inner-html>` custom element (see `Catalog.rawHtml` and
dashboard.html). A direct `property "innerHTML"` does NOT work — Elm 0.19's XSS
guard rewrites that key to `data-innerHTML` — so the fragment is passed as a
plain `content` attribute and the element assigns its own `innerHTML`. Same
trust boundary the JS already had (the fragments come from our own server,
never from the task description itself, which is escaped upstream).

**Querystring** (`?state=`, `?project=`, `?tag=`, `?sort=`) — flags-in/
port-out, the pattern `ProjectDetail.elm`/`WeeklyReview.elm` established:
the host page passes `window.location.search` in as a flag; every control
change fires the outbound `pushQuery : String -> Cmd msg` port, which the
host page wires to `history.replaceState` (see dashboard-elm.html).

**Simplifications** (documented, not silent):

  - A stale `?project=`/`?tag=` that no longer matches any present value is
    simply treated as "All" at render time (JS additionally writes the URL
    back to drop it; we don't bother — the rendered list is correct either
    way, only the URL stays stale, which self-heals on the next control
    change).
  - The annotate/tick inline forms are mutually exclusive — only one row's
    form is open at a time — mirroring `TaskList.elm`'s established
    `WaitingUi` convention, rather than the JS's fully independent
    per-row-element toggle (harmless: these forms ship implemented but
    unexercised per this phase's contract).
  - The row copy-to-clipboard button is wired through an outbound
    `copyUuid : String -> Cmd msg` port (Elm has no direct clipboard
    access), read-only and safe to exercise.
-}

import Api
import Browser
import Catalog exposing (CopyStage(..))
import Dict exposing (Dict)
import Html exposing (Html, button, div, form, h2, input, section, span, table, td, text)
import Html.Attributes as A exposing (class, disabled, hidden, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Json.Encode as E
import Process
import Task
import Ui
import Url



-- MODEL


{-| One catalog row, as `GET /api/v1/dashboard` returns it. Shape, filters, sort
and row-cell rendering all live in `Catalog`, shared with the Done page. -}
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


type alias View =
    { state : String
    , project : Maybe String
    , tag : Maybe String
    , sort : String
    , query : String
    }


{-| Which row's inline annotate/tick form is open, and its current input
value. Only one of each kind can be open at a time (see module doc). -}
type RowUi
    = NoRowUi
    | RowOpen String String


type alias State =
    { dateStr : String
    , inProgress : InProgress
    , states : Dict String (List DashTask)
    , counts : Dict String Int
    , view : View
    , annotUi : RowUi
    , tickUi : RowUi
    , waitingUi : RowUi
    , menuUi : Maybe String
    , busyId : Maybe String
    , copyUi : Maybe ( String, CopyStage )
    , banner : Maybe Ui.Banner
    }


type Model
    = Loading String
    | Failed String
    | Loaded State


type alias Flags =
    { search : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    ( Loading flags.search, fetchDashboard )



-- CONSTANTS (mirrors dashboard.js's STATES/SORTS/labels/sentinels)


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


sorts : List String
sorts =
    [ "due", "project", "urgency" ]


sortLabel : String -> String
sortLabel s =
    case s of
        "due" ->
            "Due"

        "project" ->
            "Project"

        "urgency" ->
            "Urgency"

        _ ->
            s


defaultSort : String
defaultSort =
    "due"


{-| The sort menu's (value, label) pairs — `sorts` is kept as the querystring
whitelist, so the two can't name different keys. -}
sortOptions : List ( String, String )
sortOptions =
    List.map (\s -> ( s, sortLabel s )) sorts


sorterFor : String -> (DashTask -> DashTask -> Order)
sorterFor sort =
    case sort of
        "project" ->
            Catalog.sortByProject

        "urgency" ->
            Catalog.sortByUrgency

        _ ->
            Catalog.sortByDue



-- PORTS


port pushQuery : String -> Cmd msg


port copyUuid : String -> Cmd msg


{-| Inbound: the host page signals back the uuid that was **actually** written
to the clipboard (the write promise resolved). This is the gate for showing
the "copied" state — a failed write never fires this. -}
port copyDone : (String -> msg) -> Sub msg



-- UPDATE


type Msg
    = GotModel (Result Http.Error Payload)
    | Reloaded (Result Http.Error Payload)
    | SetState String
    | SetProject String
    | SetTag String
    | SetSort String
    | SetQuery String
    | ToggleAnnot String
    | SetAnnotValue String String
    | SubmitAnnot String
    | ToggleTick String
    | SetTickValue String String
    | SubmitTick String
    | ToggleWaiting String
    | SetWaitingValue String String
    | SubmitWaiting String
    | ToggleMenu String
    | DropTask String
    | RunAction String String
    | Wrote (Result Http.Error ())
    | CopyUuid String
    | CopyDone String
    | CopyReset String


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotModel (Ok payload), Loading search ) ->
            ( Loaded (freshState search payload), Cmd.none )

        ( GotModel (Err err), Loading _ ) ->
            ( Failed (httpErrorLabel err), Cmd.none )

        ( Reloaded (Ok payload), Loaded state ) ->
            ( Loaded
                { state
                    | dateStr = payload.dateStr
                    , inProgress = payload.inProgress
                    , states = payload.states
                    , counts = payload.counts
                    , annotUi = NoRowUi
                    , tickUi = NoRowUi
                    , waitingUi = NoRowUi
                    , menuUi = Nothing
                    , busyId = Nothing
                }
            , Cmd.none
            )

        ( Reloaded (Err err), Loaded state ) ->
            ( Loaded { state | busyId = Nothing, banner = Just (Ui.warn (httpErrorLabel err)) }, Cmd.none )

        ( _, Loaded state ) ->
            updateLoaded msg state

        _ ->
            ( model, Cmd.none )


freshState : String -> Payload -> State
freshState search payload =
    { dateStr = payload.dateStr
    , inProgress = payload.inProgress
    , states = payload.states
    , counts = payload.counts
    , view = viewFromSearch search
    , annotUi = NoRowUi
    , tickUi = NoRowUi
    , waitingUi = NoRowUi
    , menuUi = Nothing
    , busyId = Nothing
    , copyUi = Nothing
    , banner = Nothing
    }


updateLoaded : Msg -> State -> ( Model, Cmd Msg )
updateLoaded msg state =
    case msg of
        SetState s ->
            withCurrentView (\v -> { v | state = s }) state

        SetProject raw ->
            withCurrentView (\v -> { v | project = nonEmpty raw }) state

        SetTag raw ->
            withCurrentView (\v -> { v | tag = nonEmpty raw }) state

        SetSort raw ->
            withCurrentView (\v -> { v | sort = raw }) state

        SetQuery raw ->
            withCurrentView (\v -> { v | query = raw }) state

        ToggleAnnot uuid ->
            ( Loaded
                { state
                    | annotUi = toggleRowUi state.annotUi uuid
                    , tickUi = NoRowUi
                    , waitingUi = NoRowUi
                    , menuUi = Nothing
                }
            , Cmd.none
            )

        SetAnnotValue uuid v ->
            ( Loaded { state | annotUi = setRowUiValue state.annotUi uuid v }, Cmd.none )

        SubmitAnnot uuid ->
            case rowUiValueFor state.annotUi uuid of
                Just note ->
                    if String.trim note == "" then
                        ( Loaded state, Cmd.none )

                    else
                        ( Loaded { state | busyId = Just uuid, annotUi = NoRowUi }
                        , postAnnotate uuid (String.trim note)
                        )

                Nothing ->
                    ( Loaded state, Cmd.none )

        ToggleTick uuid ->
            ( Loaded
                { state
                    | tickUi = toggleRowUi state.tickUi uuid
                    , annotUi = NoRowUi
                    , waitingUi = NoRowUi
                    , menuUi = Nothing
                }
            , Cmd.none
            )

        SetTickValue uuid v ->
            ( Loaded { state | tickUi = setRowUiValue state.tickUi uuid v }, Cmd.none )

        SubmitTick uuid ->
            case rowUiValueFor state.tickUi uuid of
                Just date ->
                    if String.trim date == "" then
                        ( Loaded state, Cmd.none )

                    else
                        ( Loaded { state | busyId = Just uuid, tickUi = NoRowUi }
                        , Api.tickTask Wrote uuid (String.trim date)
                        )

                Nothing ->
                    ( Loaded state, Cmd.none )

        ToggleWaiting uuid ->
            ( Loaded
                { state
                    | waitingUi = toggleRowUiPrefilled state.waitingUi uuid (blockerFor state uuid)
                    , annotUi = NoRowUi
                    , tickUi = NoRowUi
                    , menuUi = Nothing
                }
            , Cmd.none
            )

        SetWaitingValue uuid v ->
            ( Loaded { state | waitingUi = setRowUiValue state.waitingUi uuid v }, Cmd.none )

        SubmitWaiting uuid ->
            case rowUiValueFor state.waitingUi uuid of
                Just who ->
                    if String.trim who == "" then
                        ( Loaded state, Cmd.none )

                    else
                        -- The only row write here that goes through `/api/v1`
                        -- rather than the legacy `/tasks/:uuid/:action` routes:
                        -- there is no legacy waiting route, and adding a fourth
                        -- hand-rolled bucket route would grow the surface this
                        -- repo is retiring. Leaving waiting is
                        -- `RunAction uuid "next"`, which is why there is no
                        -- matching clear request.
                        ( Loaded { state | busyId = Just uuid, waitingUi = NoRowUi }
                        , Api.setWaiting Wrote uuid (String.trim who)
                        )

                Nothing ->
                    ( Loaded state, Cmd.none )

        ToggleMenu uuid ->
            ( Loaded
                { state
                    | menuUi =
                        if state.menuUi == Just uuid then
                            Nothing

                        else
                            Just uuid
                    , annotUi = NoRowUi
                    , tickUi = NoRowUi
                    , waitingUi = NoRowUi
                }
            , Cmd.none
            )

        DropTask uuid ->
            -- Taskwarrior has no cancel, so a drop is a delete; it stays
            -- recoverable until purge, which is why this needs no confirmation
            -- step (and the list pages' Drop has never had one). Goes through
            -- `/api/v1` like the waiting write — there is no legacy drop route.
            ( Loaded { state | busyId = Just uuid, menuUi = Nothing }
            , Api.dropTask Wrote uuid
            )

        RunAction uuid action ->
            ( Loaded { state | busyId = Just uuid, menuUi = Nothing }, actionCmd uuid action )

        Wrote (Ok ()) ->
            ( Loaded state, reload )

        Wrote (Err err) ->
            ( Loaded { state | busyId = Nothing, banner = Just (Ui.warn (httpErrorLabel err)) }, Cmd.none )

        CopyUuid uuid ->
            -- Enter the copying (spinner) stage for this row and fire the
            -- outbound clipboard port. Only one row is ever active; a click
            -- elsewhere supersedes the previous.
            ( Loaded { state | copyUi = Just ( uuid, Copying ) }, copyUuid uuid )

        CopyDone uuid ->
            -- The clipboard write actually resolved: show "copied" and arm the
            -- timed reset. Guard against a stale success from a superseded row.
            if activeCopyUuid state.copyUi == Just uuid then
                ( Loaded { state | copyUi = Just ( uuid, Copied ) }, resetCopyAfter uuid )

            else
                ( Loaded state, Cmd.none )

        CopyReset uuid ->
            -- Return to the resting short-uuid label, but only if this row is
            -- still the active one (a newer copy must not be cancelled).
            if activeCopyUuid state.copyUi == Just uuid then
                ( Loaded { state | copyUi = Nothing }, Cmd.none )

            else
                ( Loaded state, Cmd.none )

        GotModel _ ->
            ( Loaded state, Cmd.none )

        Reloaded _ ->
            ( Loaded state, Cmd.none )


{-| Apply a view-record patch and push the resulting querystring out. -}
withCurrentView : (View -> View) -> State -> ( Model, Cmd Msg )
withCurrentView f state =
    let
        newView =
            f state.view
    in
    ( Loaded { state | view = newView }, pushQuery (buildQuery newView) )


{-| The uuid of the row currently in a copy stage, if any. -}
activeCopyUuid : Maybe ( String, CopyStage ) -> Maybe String
activeCopyUuid copyUi =
    Maybe.map Tuple.first copyUi


{-| Arm the stage-3 reset: after a short delay fire `CopyReset` for this uuid.
Uses `Process.sleep` + `Task.perform` (both elm/core — no new package). -}
resetCopyAfter : String -> Cmd Msg
resetCopyAfter uuid =
    Process.sleep 1300 |> Task.perform (\_ -> CopyReset uuid)


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw


toggleRowUi : RowUi -> String -> RowUi
toggleRowUi rowUi uuid =
    toggleRowUiPrefilled rowUi uuid ""


{-| `toggleRowUi` with an initial input value for the newly-opened row. The
waiting form uses it to prefill the task's current blocker, so opening it on an
already-waiting task is an edit rather than a blank re-entry. -}
toggleRowUiPrefilled : RowUi -> String -> String -> RowUi
toggleRowUiPrefilled rowUi uuid prefill =
    case rowUi of
        RowOpen openId _ ->
            if openId == uuid then
                NoRowUi

            else
                RowOpen uuid prefill

        NoRowUi ->
            RowOpen uuid prefill


{-| The named blocker on one row, or "" when it has none — the waiting form's
prefill. Searches the pinned in-progress list plus every bucket list, since a
message carries only the uuid. Runs on menu open, not per keystroke. -}
blockerFor : State -> String -> String
blockerFor state uuid =
    (state.inProgress.tasks ++ List.concat (Dict.values state.states))
        |> List.filter (\t -> t.uuid == uuid)
        |> List.head
        |> Maybe.andThen .waitingOn
        |> Maybe.withDefault ""


setRowUiValue : RowUi -> String -> String -> RowUi
setRowUiValue rowUi uuid v =
    case rowUi of
        RowOpen openId _ ->
            if openId == uuid then
                RowOpen uuid v

            else
                rowUi

        NoRowUi ->
            NoRowUi


rowUiValueFor : RowUi -> String -> Maybe String
rowUiValueFor rowUi uuid =
    case rowUi of
        RowOpen openId v ->
            if openId == uuid then
                Just v

            else
                Nothing

        NoRowUi ->
            Nothing



-- HTTP


fetchDashboard : Cmd Msg
fetchDashboard =
    Http.get { url = "/api/v1/dashboard", expect = Http.expectJson GotModel payloadDecoder }


reload : Cmd Msg
reload =
    Http.get { url = "/api/v1/dashboard", expect = Http.expectJson Reloaded payloadDecoder }


{-| Map a row action to its request. done/someday/next go through `/api/v1`
(the routes that append to the sidecar event log), so ordinary dashboard
activity is recorded; start/stop still use the legacy `/tasks/:uuid/:action`
route until their `/api/v1` twin exists (Group B of the migration). Every branch
resolves to `Wrote`, so the response handling and refetch are unchanged.
-}
actionCmd : String -> String -> Cmd Msg
actionCmd uuid action =
    case action of
        "done" ->
            Api.completeTask Wrote uuid

        "someday" ->
            reBucket uuid "someday"

        "next" ->
            reBucket uuid "next"

        _ ->
            postAction uuid action


reBucket : String -> String -> Cmd Msg
reBucket uuid status =
    Api.patchTask Wrote uuid (E.object [ ( "status", E.string status ) ])


{-| The legacy `/tasks/:uuid/:action` route, still the path for start/stop —
the two row actions without an `/api/v1` twin yet.
-}
postAction : String -> String -> Cmd Msg
postAction uuid action =
    Http.post
        { url = "/tasks/" ++ uuid ++ "/" ++ action
        , body = Http.emptyBody
        , expect = Http.expectWhatever Wrote
        }


postAnnotate : String -> String -> Cmd Msg
postAnnotate uuid note =
    Http.post
        { url = "/tasks/" ++ uuid ++ "/annotate"
        , body = Http.jsonBody (E.object [ ( "note", E.string note ) ])
        , expect = Http.expectWhatever Wrote
        }


httpErrorLabel : Http.Error -> String
httpErrorLabel err =
    case err of
        Http.BadStatus code ->
            "Request failed (" ++ String.fromInt code ++ ")"

        Http.BadBody detail ->
            "Unexpected response: " ++ detail

        Http.Timeout ->
            "Request timed out"

        Http.NetworkError ->
            "Network error"

        Http.BadUrl url ->
            "Bad URL: " ++ url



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



-- QUERYSTRING


viewFromSearch : String -> View
viewFromSearch search =
    let
        params =
            paramsFrom search
    in
    { state = Dict.get "state" params |> Maybe.withDefault "" |> oneOfOr chipStates defaultState
    , project = Dict.get "project" params
    , tag = Dict.get "tag" params
    , sort = Dict.get "sort" params |> Maybe.withDefault "" |> oneOfOr sorts defaultSort
    , query = Dict.get "q" params |> Maybe.withDefault ""
    }


oneOfOr : List String -> String -> String -> String
oneOfOr allowed fallback candidate =
    if List.member candidate allowed then
        candidate

    else
        fallback


paramsFrom : String -> Dict String String
paramsFrom search =
    search
        |> stripLeadingQuestionMark
        |> String.split "&"
        |> List.filterMap paramPair
        |> Dict.fromList


stripLeadingQuestionMark : String -> String
stripLeadingQuestionMark s =
    if String.startsWith "?" s then
        String.dropLeft 1 s

    else
        s


paramPair : String -> Maybe ( String, String )
paramPair pair =
    case String.split "=" pair of
        [ k, v ] ->
            Just ( k, Maybe.withDefault v (Url.percentDecode v) )

        _ ->
            Nothing


buildQuery : View -> String
buildQuery v =
    let
        params =
            List.filterMap identity
                [ if v.state /= defaultState then
                    Just ("state=" ++ v.state)

                  else
                    Nothing
                , v.project |> Maybe.map (\p -> "project=" ++ Url.percentEncode p)
                , v.tag |> Maybe.map (\t -> "tag=" ++ Url.percentEncode t)
                , if String.trim v.query /= "" then
                    Just ("q=" ++ Url.percentEncode v.query)

                  else
                    Nothing
                , if v.sort /= defaultSort then
                    Just ("sort=" ++ v.sort)

                  else
                    Nothing
                ]
    in
    if List.isEmpty params then
        ""

    else
        "?" ++ String.join "&" params



-- FILTER / SORT (bucket selection here; the rest is Catalog's)


{-| Every bucket's rows, unioned — the source for the project/tag dropdowns, so
they offer what exists anywhere in the catalog rather than only in the selected
bucket. -}
allRows : Dict String (List DashTask) -> List DashTask
allRows byState =
    List.concatMap (\s -> Dict.get s byState |> Maybe.withDefault []) states


{-| The row source for a chip: the "all" chip unions every bucket (buckets are
disjoint by construction on the server), any other chip is its own bucket. -}
rowsForState : String -> Dict String (List DashTask) -> List DashTask
rowsForState s byState =
    if s == allState then
        List.concatMap (\k -> Dict.get k byState |> Maybe.withDefault []) states

    else
        Dict.get s byState |> Maybe.withDefault []


selectRows : State -> Catalog.ProjectOpts -> List String -> List DashTask
selectRows state opts tags =
    rowsForState state.view.state state.states
        |> Catalog.applyFilters state.view opts tags
        |> List.sortWith (sorterFor state.view.sort)


{-| Per-bucket counts for the state chips, narrowed by the active project + tag
filters — so a chip badge reflects what that chip would show under the current
filters, not the unfiltered store total. -}
filteredCounts : State -> Catalog.ProjectOpts -> List String -> Dict String Int
filteredCounts state opts tags =
    List.foldl
        (\s acc ->
            rowsForState s state.states
                |> Catalog.applyFilters state.view opts tags
                |> List.length
                |> (\n -> Dict.insert s n acc)
        )
        Dict.empty
        chipStates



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
                opts =
                    Catalog.projectOptions (allRows state.states)

                tags =
                    Catalog.tagOptions (allRows state.states)

                -- Active tasks are only ever shown here (never in a bucket), so
                -- search narrows this pinned section directly — project/tag keep
                -- their existing behaviour of not scoping in-progress.
                activeRows =
                    Catalog.filterByQuery state.view.query state.inProgress.tasks
            in
            div [ class "stack" ]
                [ Html.p [ class "text-fg-2" ] [ text state.dateStr ]
                , case state.banner of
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


inProgressSection : RowState a -> List DashTask -> Html Msg
inProgressSection rs tasks =
    section []
        [ h2 [] [ text "In progress ", span [ class "count" ] [ text (String.fromInt (List.length tasks)) ] ]
        , table [ class "task-table" ]
            [ Catalog.keyedRows (taskRow rs { showNext = False, hideSomeday = False }) tasks ]
        ]


listSection : State -> Catalog.ProjectOpts -> List String -> Html Msg
listSection state opts tags =
    let
        rows =
            selectRows state opts tags

        showNext =
            state.view.state /= "next"

        hideSomeday =
            state.view.state == "someday"

        filterLabel =
            Catalog.filterLabel state.view opts tags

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
                table [ class "task-table" ]
                    [ Catalog.keyedRows (taskRow state { showNext = showNext, hideSomeday = hideSomeday }) rows ]
    in
    section []
        [ h2 [] [ text "Catalog" ]
        , div [ class "flex flex-wrap items-end justify-between gap-4 mb-5 border-b border-rule" ]
            [ filterBar state.view (filteredCounts state opts tags)
            , div [ class "flex flex-wrap items-center gap-4 pb-2" ]
                [ Catalog.searchControl SetQuery state.view.query
                , Catalog.projectControl SetProject state.view.project opts
                , Catalog.tagControl SetTag state.view.tag tags
                , Catalog.sortControl SetSort sortOptions state.view.sort
                ]
            ]
        , body
        ]


filterBar : View -> Dict String Int -> Html Msg
filterBar v counts =
    div [ class "flex gap-1" ]
        (List.map (stateChip v counts) chipStates)


stateChip : View -> Dict String Int -> String -> Html Msg
stateChip v counts s =
    button
        [ class ("tab-btn" ++ (if s == v.state then " active" else ""))
        , type_ "button"
        , onClick (SetState s)
        ]
        [ text (stateLabel s ++ " ")
        , span [ class "count" ] [ text (String.fromInt (Dict.get s counts |> Maybe.withDefault 0)) ]
        ]


type alias RowOpts =
    { showNext : Bool, hideSomeday : Bool }


{-| Whether a row sits in the waiting bucket. Keyed off the tag, never off
`waitingOn` — the tag is what the buckets are built from, and the field is only
kept in step with it (cleared when the tag comes off). -}
isWaiting : DashTask -> Bool
isWaiting t =
    List.member "waiting" t.tags


{-| The slice of `State` a row needs to render: which row is busy, which has the
copy button mid-feedback, which of the three inline forms is open, and which row
has its menu popped.

An **extensible** record, so the row functions take `state` itself rather than
six positional arguments or a hand-copied projection of it — adding a per-row UI
field means naming it here only, with no copy function to keep in step. -}
type alias RowState a =
    { a
        | busyId : Maybe String
        , copyUi : Maybe ( String, CopyStage )
        , annotUi : RowUi
        , tickUi : RowUi
        , waitingUi : RowUi
        , menuUi : Maybe String
    }


taskRow : RowState a -> RowOpts -> DashTask -> Html Msg
taskRow rs opts t =
    let
        busy =
            rs.busyId == Just t.uuid

        copyStage =
            case rs.copyUi of
                Just ( uuid, stage ) ->
                    if uuid == t.uuid then
                        Just stage

                    else
                        Nothing

                Nothing ->
                    Nothing
    in
    Html.tr [ class t.cardClass ]
        [ td [ class "c-copyid" ]
            [ Catalog.copyIdButton CopyUuid copyStage t ]
        , td [ class "c-desc" ]
            [ div [ class "desc-line" ] [ span [ class "desc font-semibold" ] [ text t.desc ] ]
            , Catalog.notesView t.notes
            , Catalog.pillsRow t.pills
            , Catalog.annotationsView t.annotations
            ]
        , td [ class "c-meta" ] [ Catalog.rawHtml (String.join " · " t.metaBits) ]
        , td [ class "c-default" ]
            [ if t.isActive then
                button [ class "btn", type_ "button", disabled busy, onClick (RunAction t.uuid "done") ] [ text "done" ]

              else
                button [ class "btn", type_ "button", disabled busy, onClick (RunAction t.uuid "start") ] [ text "start" ]
            ]
        , td [ class "c-actions" ]
            [ div [ class "row-menu" ]
                [ button
                    [ class "btn ghost menu-toggle"
                    , type_ "button"
                    , A.attribute "aria-label" "actions"
                    , disabled busy
                    , onClick (ToggleMenu t.uuid)
                    ]
                    [ Ui.icon "dots" ]
                , if rs.menuUi == Just t.uuid then
                    div [ class "menu-pop" ] (menuItems busy opts t)

                  else
                    text ""
                ]
            , tickForm busy rs.tickUi t
            , annotForm busy rs.annotUi t
            , waitingForm busy rs.waitingUi t
            ]
        ]


{-| The actions available inside a row's popover menu. Order mirrors the old
inline layout: Next, Start/Stop, Someday, Waiting, then the two form-openers. -}
menuItems : Bool -> RowOpts -> DashTask -> List (Html Msg)
menuItems busy opts t =
    List.concat
        [ if opts.showNext then
            -- Always "Next", never relabelled for the row's current bucket: the
            -- menu reads the same on every screen, so the item does not move or
            -- rename under you. On a waiting row this is also the way out of the
            -- bucket — the server clears `waitingon` with the tag.
            [ menuBtn busy "arrow-right" "" "Next" (RunAction t.uuid "next") ]

          else
            []
        , if t.isActive then
            -- Started task: default action (Done) is the direct button; the
            -- menu carries Stop (un-start).
            [ menuBtn busy "square" "" "Stop" (RunAction t.uuid "stop") ]

          else
            []
        , if t.isActive || opts.hideSomeday then
            []

          else
            [ menuBtn busy "moon" "" "Someday" (RunAction t.uuid "someday") ]
        , -- Both barred for a started task: it can be neither blocked on someone
          -- else nor deferred while it is actively being worked on.
          if t.isActive then
            []

          else
            [ menuBtn busy
                "user"
                "waiting-toggle"
                (if isWaiting t then
                    "Blocker…"

                 else
                    "Waiting…"
                )
                (ToggleWaiting t.uuid)
            , menuBtn busy "clock" "tick-toggle" "Tickler…" (ToggleTick t.uuid)
            ]
        , [ menuBtn busy "edit" "annot-toggle" "Note…" (ToggleAnnot t.uuid) ]
        , if t.isActive then
            -- Non-started task: default action (Start) is the direct button;
            -- Done lives in the menu.
            []

          else
            [ menuBtn busy "check" "" "Done" (RunAction t.uuid "done") ]
        , -- Last, and the only danger-styled item: the destructive action should
          -- not sit adjacent to Done in the hit area.
          [ menuBtn busy "trash" "danger" "Drop" (DropTask t.uuid) ]
        ]


menuBtn : Bool -> String -> String -> String -> Msg -> Html Msg
menuBtn busy iconName extraClass label msg =
    button
        [ class
            ("menu-item"
                ++ (if extraClass == "" then
                        ""

                    else
                        " " ++ extraClass
                   )
            )
        , type_ "button"
        , disabled busy
        , onClick msg
        ]
        [ Ui.icon iconName, span [ class "menu-item-label" ] [ text label ] ]


{-| The tickler date form. Opened from the row menu's "Tickler…" item; hidden
until then. Kept as its own node (not inside the popover) so it stays visible
after the menu closes. -}
tickForm : Bool -> RowUi -> DashTask -> Html Msg
tickForm busy tickUi t =
    form
        [ class "tick-form"
        , hidden (rowUiValueFor tickUi t.uuid == Nothing)
        , onSubmit (SubmitTick t.uuid)
        ]
        [ input
            [ class "input tick-input"
            , type_ "date"
            , A.required True
            , value (Maybe.withDefault "" (rowUiValueFor tickUi t.uuid))
            , onInput (SetTickValue t.uuid)
            ]
            []
        , button [ class "btn ghost tick-set", type_ "submit", disabled busy ] [ text "set" ]
        ]


{-| The "waiting on whom?" form. Opened from the row menu's Waiting…/Blocker…
item, prefilled with the task's current blocker when it has one. Mirrors
`TaskList`'s inline widget on the list pages, and like `tickForm` it lives
outside the popover so it survives the menu closing.

Submitting parks the task in the waiting bucket; the blocker is `required`
because the server rejects a blank one. -}
waitingForm : Bool -> RowUi -> DashTask -> Html Msg
waitingForm busy waitingUi t =
    form
        [ class "waiting-form"
        , hidden (rowUiValueFor waitingUi t.uuid == Nothing)
        , onSubmit (SubmitWaiting t.uuid)
        ]
        [ input
            [ class "input waiting-input"
            -- Same copy as TaskList's widget on the list pages: one control, so
            -- one wording.
            , A.placeholder "Waiting on whom?"
            , A.autocomplete False
            , A.required True
            , value (Maybe.withDefault "" (rowUiValueFor waitingUi t.uuid))
            , onInput (SetWaitingValue t.uuid)
            ]
            []
        , button [ class "btn ghost waiting-set", type_ "submit", disabled busy ] [ text "Set" ]
        ]


{-| The note form. Opened from the row menu's "Note…" item; hidden until then. -}
annotForm : Bool -> RowUi -> DashTask -> Html Msg
annotForm busy annotUi t =
    form
        [ class "annot-form"
        , hidden (rowUiValueFor annotUi t.uuid == Nothing)
        , onSubmit (SubmitAnnot t.uuid)
        ]
        [ input
            [ class "input annot-input"
            , A.placeholder "add a note…"
            , A.autocomplete False
            , value (Maybe.withDefault "" (rowUiValueFor annotUi t.uuid))
            , onInput (SetAnnotValue t.uuid)
            ]
            []
        ]



-- MAIN


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> copyDone CopyDone
        }
