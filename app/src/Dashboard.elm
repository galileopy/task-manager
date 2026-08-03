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
and `Ui.warn`/`Ui.bannerView` are still reused directly.

To reproduce the "splice trusted HTML" behavior, `metaBits`/`annotations` are
rendered through the `<inner-html>` custom element (see `rawHtml` and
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
import Dict exposing (Dict)
import Html exposing (Html, button, div, form, h2, input, label, option, section, select, span, table, td, text, tr)
import Html.Attributes as A exposing (class, disabled, hidden, id, selected, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Html.Keyed
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Json.Encode as E
import Process
import Task
import Ui
import Url



-- MODEL


type alias Pill =
    { cls : String, text : String }


type alias DashTask =
    { cardClass : String
    , desc : String
    , metaBits : List String
    , uuid : String
    , shortUuid : String
    , isActive : Bool
    , pills : List Pill
    , notes : Maybe String
    , annotations : List String
    , project : Maybe String
    , tags : List String

    -- Who the task is blocked on. Only meaningful while `tags` carries
    -- "waiting" (the server clears it when that tag comes off), so read the tag
    -- to decide whether a row is waiting — never this field's presence.
    , waitingOn : Maybe String
    , urgency : Float
    , dueISO : Maybe String
    , searchText : String
    }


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


{-| The copy-id feedback stage for the single row whose button is active.
`Copying` shows a spinner (fired on click); `Copied` shows the green "copied"
label and is only reached when the clipboard write actually resolves. -}
type CopyStage
    = Copying
    | Copied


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


noProject : String
noProject =
    "__none__"


noProjectLabel : String
noProjectLabel =
    "(no project)"


tabTags : List String
tabTags =
    [ "in", "next", "waiting", "someday" ]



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
                        , postTick uuid date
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
            ( Loaded { state | busyId = Just uuid, menuUi = Nothing }, postAction uuid action )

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


postTick : String -> String -> Cmd Msg
postTick uuid date =
    Http.post
        { url = "/tasks/" ++ uuid ++ "/tick"
        , body = Http.jsonBody (E.object [ ( "date", E.string date ) ])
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


pillDecoder : D.Decoder Pill
pillDecoder =
    D.map2 Pill
        (D.field "cls" D.string)
        (D.field "text" D.string)


taskDecoder : D.Decoder DashTask
taskDecoder =
    D.succeed DashTask
        |> required "cardClass" D.string
        |> required "desc" D.string
        |> required "metaBits" (D.list D.string)
        |> required "uuid" D.string
        |> required "shortUuid" D.string
        |> required "isActive" D.bool
        |> required "pills" (D.list pillDecoder)
        |> required "notes" (D.nullable D.string)
        |> required "annotations" (D.list D.string)
        |> required "project" (D.nullable D.string)
        |> required "tags" (D.list D.string)
        |> required "waitingOn" (D.nullable D.string)
        |> required "urgency" D.float
        |> required "dueISO" (D.nullable D.string)
        |> required "searchText" D.string


inProgressDecoder : D.Decoder InProgress
inProgressDecoder =
    D.map2 InProgress
        (D.field "count" D.int)
        (D.field "tasks" (D.list taskDecoder))


payloadDecoder : D.Decoder Payload
payloadDecoder =
    D.succeed Payload
        |> required "dateStr" D.string
        |> required "inProgress" inProgressDecoder
        |> required "states" (D.dict (D.list taskDecoder))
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



-- FILTER / SORT (mirrors dashboard.js's projectOptions/tagOptions/effective*/SORTERS)


type alias ProjectOpts =
    { names : List String, hasNone : Bool }


projectOptions : Dict String (List DashTask) -> ProjectOpts
projectOptions byState =
    let
        allTasks =
            List.concatMap (\s -> Dict.get s byState |> Maybe.withDefault []) states

        names =
            allTasks
                |> List.filterMap .project
                |> List.foldl
                    (\p acc ->
                        if List.member p acc then
                            acc

                        else
                            p :: acc
                    )
                    []
                |> List.sort

        hasNone =
            List.any (\t -> t.project == Nothing) allTasks
    in
    { names = names, hasNone = hasNone }


tagOptions : Dict String (List DashTask) -> List String
tagOptions byState =
    states
        |> List.concatMap (\s -> Dict.get s byState |> Maybe.withDefault [])
        |> List.concatMap .tags
        |> List.filter (\t -> not (List.member t tabTags))
        |> List.foldl
            (\t acc ->
                if List.member t acc then
                    acc

                else
                    t :: acc
            )
            []
        |> List.sort


effectiveProject : Maybe String -> ProjectOpts -> Maybe String
effectiveProject viewProject opts =
    case viewProject of
        Just p ->
            if p == noProject then
                if opts.hasNone then
                    Just noProject

                else
                    Nothing

            else if List.member p opts.names then
                Just p

            else
                Nothing

        Nothing ->
            Nothing


effectiveTag : Maybe String -> List String -> Maybe String
effectiveTag viewTag tags =
    case viewTag of
        Just t ->
            if List.member t tags then
                Just t

            else
                Nothing

        Nothing ->
            Nothing


{-| The row source for a chip: the "all" chip unions every bucket (buckets are
disjoint by construction on the server), any other chip is its own bucket. -}
rowsForState : String -> Dict String (List DashTask) -> List DashTask
rowsForState s byState =
    if s == allState then
        List.concatMap (\k -> Dict.get k byState |> Maybe.withDefault []) states

    else
        Dict.get s byState |> Maybe.withDefault []


selectRows : State -> ProjectOpts -> List String -> List DashTask
selectRows state opts tags =
    rowsForState state.view.state state.states
        |> applyFilters state.view opts tags
        |> List.sortWith (sorterFor state.view.sort)


{-| Apply the active project + tag filters (not the state chip, not the sort) to
a bucket's task list. Shared by the visible-list builder and the chip counts so
both narrow together. -}
applyFilters : View -> ProjectOpts -> List String -> List DashTask -> List DashTask
applyFilters v opts tags list =
    let
        byProject =
            case effectiveProject v.project opts of
                Just p ->
                    if p == noProject then
                        List.filter (\t -> t.project == Nothing) list

                    else
                        List.filter (\t -> t.project == Just p) list

                Nothing ->
                    list

        byTag =
            case effectiveTag v.tag tags of
                Just t ->
                    List.filter (\task -> List.member t task.tags) byProject

                Nothing ->
                    byProject
    in
    filterByQuery v.query byTag


{-| Free-text search over `searchText` (server-built: description + annotation
text, already lowercased). Whitespace-separated terms are ANDed; a term matches
by case-insensitive substring, or — for a typo — by a length-scaled edit
distance against any single word of the haystack. An empty query is a no-op. -}
filterByQuery : String -> List DashTask -> List DashTask
filterByQuery raw list =
    if String.trim raw == "" then
        list

    else
        List.filter (\t -> queryMatches raw t.searchText) list


queryMatches : String -> String -> Bool
queryMatches raw haystack =
    raw
        |> String.toLower
        |> String.words
        |> List.all (\term -> termMatches term haystack)


termMatches : String -> String -> Bool
termMatches term haystack =
    if String.contains term haystack then
        True

    else
        let
            budget =
                fuzzyBudget (String.length term)
        in
        (budget > 0)
            && (haystack
                    |> String.words
                    |> List.any (\word -> levenshtein term word <= budget)
               )


{-| Typo tolerance scaled to term length: exact-only for short terms (so a
3-letter term can't fuzz into unrelated words), one edit for medium, two for
long. -}
fuzzyBudget : Int -> Int
fuzzyBudget n =
    if n <= 3 then
        0

    else if n <= 6 then
        1

    else
        2


{-| Levenshtein edit distance, two-row dynamic program (no package needed). Each
row i is built from row i-1 by threading the left cell and the diagonal across
the b-characters; `prevRow` always has length `String.length b + 1`. -}
levenshtein : String -> String -> Int
levenshtein a b =
    let
        bChars =
            String.toList b

        rowStep : Char -> List Int -> List Int
        rowStep ca prevRow =
            case prevRow of
                [] ->
                    []

                topLeft :: prevRest ->
                    let
                        iVal =
                            topLeft + 1

                        step : ( Char, Int ) -> ( Int, Int, List Int ) -> ( Int, Int, List Int )
                        step ( bc, above ) ( left, diag, acc ) =
                            let
                                cost =
                                    if bc == ca then
                                        0

                                    else
                                        1

                                cell =
                                    min (min (left + 1) (above + 1)) (diag + cost)
                            in
                            ( cell, above, cell :: acc )

                        ( _, _, revCells ) =
                            List.foldl step
                                ( iVal, topLeft, [] )
                                (List.map2 Tuple.pair bChars prevRest)
                    in
                    iVal :: List.reverse revCells

        finalRow =
            List.foldl rowStep (List.range 0 (List.length bChars)) (String.toList a)
    in
    List.foldl (\x _ -> x) 0 finalRow


{-| Per-bucket counts for the state chips, narrowed by the active project + tag
filters — so a chip badge reflects what that chip would show under the current
filters, not the unfiltered store total. -}
filteredCounts : State -> ProjectOpts -> List String -> Dict String Int
filteredCounts state opts tags =
    List.foldl
        (\s acc ->
            rowsForState s state.states
                |> applyFilters state.view opts tags
                |> List.length
                |> (\n -> Dict.insert s n acc)
        )
        Dict.empty
        chipStates


sorterFor : String -> (DashTask -> DashTask -> Order)
sorterFor sort =
    case sort of
        "project" ->
            sortByProject

        "urgency" ->
            sortByUrgency

        _ ->
            sortByDue


sortByUrgency : DashTask -> DashTask -> Order
sortByUrgency a b =
    compare b.urgency a.urgency


sortByDue : DashTask -> DashTask -> Order
sortByDue a b =
    if a.dueISO == b.dueISO then
        sortByUrgency a b

    else
        case ( a.dueISO, b.dueISO ) of
            ( Nothing, _ ) ->
                GT

            ( _, Nothing ) ->
                LT

            ( Just da, Just db ) ->
                compare da db


sortByProject : DashTask -> DashTask -> Order
sortByProject a b =
    if a.project == b.project then
        sortByUrgency a b

    else
        case ( a.project, b.project ) of
            ( Nothing, _ ) ->
                GT

            ( _, Nothing ) ->
                LT

            ( Just pa, Just pb ) ->
                compare pa pb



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
                    projectOptions state.states

                tags =
                    tagOptions state.states

                -- Active tasks are only ever shown here (never in a bucket), so
                -- search narrows this pinned section directly — project/tag keep
                -- their existing behaviour of not scoping in-progress.
                activeRows =
                    filterByQuery state.view.query state.inProgress.tasks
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
            [ keyedRows (taskRow rs { showNext = False, hideSomeday = False }) tasks ]
        ]


listSection : State -> ProjectOpts -> List String -> Html Msg
listSection state opts tags =
    let
        rows =
            selectRows state opts tags

        showNext =
            state.view.state /= "next"

        hideSomeday =
            state.view.state == "someday"

        filterLabel =
            [ effectiveProject state.view.project opts
                |> Maybe.map
                    (\p ->
                        "in "
                            ++ (if p == noProject then
                                    noProjectLabel

                                else
                                    p
                               )
                    )
            , effectiveTag state.view.tag tags |> Maybe.map (\t -> "tagged " ++ t)
            , if String.trim state.view.query /= "" then
                Just ("matching \"" ++ String.trim state.view.query ++ "\"")

              else
                Nothing
            ]
                |> List.filterMap identity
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

            else
                table [ class "task-table" ]
                    [ keyedRows (taskRow state { showNext = showNext, hideSomeday = hideSomeday }) rows ]
    in
    section []
        [ h2 [] [ text "Catalog" ]
        , div [ class "flex flex-wrap items-end justify-between gap-4 mb-5 border-b border-rule" ]
            [ filterBar state.view (filteredCounts state opts tags)
            , div [ class "flex flex-wrap items-center gap-4 pb-2" ]
                [ searchControl state.view
                , projectControl state.view opts
                , tagControl state.view tags
                , sortControl state.view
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


projectControl : View -> ProjectOpts -> Html Msg
projectControl v opts =
    let
        allOption =
            option [ value "", selected (v.project == Nothing) ] [ text "All projects" ]

        nameOptions =
            List.map (\name -> option [ value name, selected (v.project == Just name) ] [ text name ]) opts.names

        noneOption =
            if opts.hasNone then
                [ option [ value noProject, selected (v.project == Just noProject) ] [ text noProjectLabel ] ]

            else
                []
    in
    label [ class "inline-flex items-center gap-2 text-caption text-em" ]
        [ text "project"
        , select [ class "input w-auto text-ui py-2 pl-3 pr-10", onInput SetProject ]
            (allOption :: nameOptions ++ noneOption)
        ]


tagControl : View -> List String -> Html Msg
tagControl v tags =
    let
        allOption =
            option [ value "", selected (v.tag == Nothing) ] [ text "All tags" ]

        tagOpts =
            List.map (\t -> option [ value t, selected (v.tag == Just t) ] [ text t ]) tags
    in
    label [ class "inline-flex items-center gap-2 text-caption text-em" ]
        [ text "tag"
        , select [ class "input w-auto text-ui py-2 pl-3 pr-10", onInput SetTag ] (allOption :: tagOpts)
        ]


searchControl : View -> Html Msg
searchControl v =
    label [ class "inline-flex items-center gap-2 text-caption text-em" ]
        [ text "search"
        , div [ class "relative" ]
            [ input
                [ class "input w-56 text-ui py-2 pl-3 pr-8"
                , type_ "text"
                , A.placeholder "desc or notes…"
                , A.autocomplete False
                , value v.query
                , onInput SetQuery
                ]
                []
            , if v.query /= "" then
                button
                    [ class "absolute inset-y-0 right-2 flex items-center text-fg-2 hover:text-fg"
                    , type_ "button"
                    , A.attribute "aria-label" "clear search"
                    , onClick (SetQuery "")
                    ]
                    [ text "×" ]

              else
                text ""
            ]
        ]


sortControl : View -> Html Msg
sortControl v =
    label [ class "inline-flex items-center gap-2 text-caption text-em" ]
        [ text "sort"
        , select [ class "input w-auto text-ui py-2 pl-3 pr-10", onInput SetSort ]
            (List.map (\s -> option [ value s, selected (s == v.sort) ] [ text (sortLabel s) ]) sorts)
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
            [ copyIdButton copyStage t ]
        , td [ class "c-desc" ]
            [ div [ class "desc-line" ] [ span [ class "desc font-semibold" ] [ text t.desc ] ]
            , notesView t.notes
            , pillsRow t.pills
            , annotationsView t.annotations
            ]
        , td [ class "c-meta" ] [ rawHtml (String.join " · " t.metaBits) ]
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


{-| The copy-id button. Resting state shows the short uuid; a click enters the
`Copying` spinner stage, and a resolved clipboard write flips it to the green
"copied" label before the timed reset returns it to rest. -}
copyIdButton : Maybe CopyStage -> DashTask -> Html Msg
copyIdButton copyStage t =
    let
        ( extraClass, body ) =
            case copyStage of
                Just Copying ->
                    ( " is-copying", [ span [ class "copy-spinner", A.attribute "aria-hidden" "true" ] [] ] )

                Just Copied ->
                    ( " is-copied", [ Ui.icon "check", span [ class "copy-id-label" ] [ text "copied" ] ] )

                Nothing ->
                    ( "", [ Ui.icon "copy", span [ class "copy-id-label" ] [ text t.shortUuid ] ] )
    in
    button
        [ class ("btn ghost copy-id" ++ extraClass)
        , type_ "button"
        , A.attribute "title" "copy id"
        , A.attribute "aria-label" "copy id"
        , onClick (CopyUuid t.uuid)
        ]
        body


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


{-| A keyed `<tbody>`: each row is tagged with its task uuid so Elm's virtual
DOM patches only the rows that actually changed after a reload, instead of
rebuilding the whole table subtree. Without this a single row action re-creates
every row's DOM (the visible "flicker" / relayout on every interaction). -}
keyedRows : (DashTask -> Html Msg) -> List DashTask -> Html Msg
keyedRows render tasks =
    Html.Keyed.node "tbody" [] (List.map (\t -> ( t.uuid, render t )) tasks)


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


{-| Pills get their own row under the title (not inline with it). -}
pillsRow : List Pill -> Html Msg
pillsRow pills =
    if List.isEmpty pills then
        text ""

    else
        div [ class "mt-1" ] (pillsView pills)


pillsView : List Pill -> List (Html Msg)
pillsView pills =
    if List.isEmpty pills then
        []

    else
        [ span [ class "tags" ]
            (List.map
                (\p ->
                    span
                        [ class
                            ("pill"
                                ++ (if p.cls == "" then
                                        ""

                                    else
                                        " " ++ p.cls
                                   )
                            )
                        ]
                        [ text p.text ]
                )
                pills
            )
        ]


notesView : Maybe String -> Html Msg
notesView notes =
    case notes of
        Just n ->
            if String.isEmpty (String.trim n) then
                text ""

            else
                div [ class "body-note" ] [ rawHtml n ]

        Nothing ->
            text ""


annotationsView : List String -> Html Msg
annotationsView annotations =
    if List.isEmpty annotations then
        text ""

    else
        Html.node "details"
            [ class "annots-card" ]
            [ Html.node "summary"
                [ class "annots-summary" ]
                [ text (annotationsLabel (List.length annotations)) ]
            , div [ class "annots" ]
                (List.map (\a -> div [ class "body-note" ] [ rawHtml a ]) annotations)
            ]


annotationsLabel : Int -> String
annotationsLabel n =
    String.fromInt n
        ++ (if n == 1 then
                " annotation"

            else
                " annotations"
           )


{-| Splice a pre-escaped HTML fragment (server-built, e.g. a due `<span>` or an
annotation `<a>` link) into the DOM. Elm 0.19 rewrites a `property "innerHTML"`
to a `data-innerHTML` attribute as an XSS guard, so that approach renders
nothing — instead we hand the fragment to the `<inner-html>` custom element
(defined in dashboard.html), which assigns its own `innerHTML` from the plain
`content` attribute. Same trust boundary the JS version had: the fragment comes
from our own server, never from the (escaped-upstream) task description. -}
rawHtml : String -> Html Msg
rawHtml html =
    Html.node "inner-html" [ A.attribute "content" html ] []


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
