-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

port module CatalogTable exposing
    ( Model, Msg, OutMsg(..), init, update, subscriptions, settle
    , Config, RowOpts, MenuItem, defaultRowOpts, noExtras
    , tableView, rowView
    , Filters, defaultFilters, filtersActive, FilterMsgs, filterControls, selectRows
    )

{-| The catalog table's **interactive** half: the row actions, the popover menu,
the three inline forms (note / tickler / blocker), the copy-id clipboard port,
and the filter toolbar over one `Filters` record.

`Catalog` owns the row shape and the pure filter/sort/cell machinery, shared with
the read-only Done page. This module is what a page embeds when its rows are
*writable* — it holds the per-row UI state, runs the writes through `Api`, and
reports back with an `OutMsg` (the embedded-component pattern `TaskList` used
before it, which this replaced across every list page).

Embedding it:

  - keep a `CatalogTable.Model` in your page model and one `Filters` per list;
  - route its `Msg` through your own, and act on the `OutMsg`: `Reload` means a
    write landed and your view model is stale; `Extra action uuid` is one of your
    own `extraMenuItems` being clicked (Ready and Project detail use it to open
    their edit modal, which this module knows nothing about);
  - call `settle` when the refetch arrives, to close the forms and clear `busyId`;
  - subscribe to `subscriptions` — the clipboard port's inbound half.

The host page must define the `<inner-html>` custom element and wire the
`copyUuid`/`copyDone` port pair (see `app/dashboard.html`); every page that
mounts this table needs both.

-}

import Api
import Catalog exposing (CopyStage(..))
import Html exposing (Html, a, button, div, form, input, span, table, td, text)
import Html.Attributes as A exposing (class, disabled, hidden, href, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Http
import Json.Encode as E
import Process
import Task
import Ui



-- PORTS
-- Declared here rather than per page: the table owns the copy-id button, so the
-- pair travels with it and each host page only has to subscribe the JS side.


port copyUuid : String -> Cmd msg


{-| Inbound: the host page signals back the uuid that was **actually** written to
the clipboard (the write promise resolved). This is the gate for showing the
"copied" state — a failed write never fires this.
-}
port copyDone : (String -> msg) -> Sub msg



-- MODEL


{-| Which row's inline form is open, and its current input value. Only one of
each kind is open at a time — a second row's form supersedes the first.
-}
type RowUi
    = NoRowUi
    | RowOpen String String


{-| The per-row UI state: which row is mid-write, which has the copy button in
feedback, which of the three inline forms is open, which has its menu popped, and
the banner a failed write leaves behind.
-}
type alias Model =
    { busyId : Maybe String
    , copyUi : Maybe ( String, CopyStage )
    , annotUi : RowUi
    , tickUi : RowUi
    , waitingUi : RowUi
    , menuUi : Maybe String
    , banner : Maybe Ui.Banner
    }


init : Model
init =
    { busyId = Nothing
    , copyUi = Nothing
    , annotUi = NoRowUi
    , tickUi = NoRowUi
    , waitingUi = NoRowUi
    , menuUi = Nothing
    , banner = Nothing
    }


{-| Return to rest after the host's refetch lands: close every form, drop the
menu, release the busy row. The copy stage is deliberately kept — it is timed
feedback on a read, unrelated to the write that triggered the reload.
-}
settle : Model -> Model
settle model =
    { model
        | annotUi = NoRowUi
        , tickUi = NoRowUi
        , waitingUi = NoRowUi
        , menuUi = Nothing
        , busyId = Nothing
    }


subscriptions : Sub Msg
subscriptions =
    copyDone CopyDone



-- UPDATE


type Msg
    = ToggleAnnot String
    | SetAnnotValue String String
    | SubmitAnnot String
    | ToggleTick String
    | SetTickValue String String
    | SubmitTick String
    | ToggleWaiting String String
    | SetWaitingValue String String
    | SubmitWaiting String
    | ToggleMenu String
    | DropTask String
    | RunAction String String
    | RunExtra String String
    | Wrote (Result Http.Error ())
    | CopyUuid String
    | CopyDone String
    | CopyReset String


{-| What the table needs the host to do. `Reload` follows every landed write —
the table holds no rows of its own, so only the host can refetch them.
-}
type OutMsg
    = None
    | Reload
    | Extra String String


update : Msg -> Model -> ( Model, Cmd Msg, OutMsg )
update msg model =
    let
        -- Opening one inline form closes the other two and the menu: they share
        -- the row's action cell, so two open at once would overlap.
        closedForms =
            { model | annotUi = NoRowUi, tickUi = NoRowUi, waitingUi = NoRowUi, menuUi = Nothing }
    in
    case msg of
        ToggleAnnot uuid ->
            ( { closedForms | annotUi = toggleRowUi model.annotUi uuid "" }, Cmd.none, None )

        SetAnnotValue uuid v ->
            ( { model | annotUi = setRowUiValue model.annotUi uuid v }, Cmd.none, None )

        SubmitAnnot uuid ->
            submitForm model model.annotUi uuid (\m -> { m | annotUi = NoRowUi }) (Api.annotateTask Wrote uuid)

        ToggleTick uuid ->
            ( { closedForms | tickUi = toggleRowUi model.tickUi uuid "" }, Cmd.none, None )

        SetTickValue uuid v ->
            ( { model | tickUi = setRowUiValue model.tickUi uuid v }, Cmd.none, None )

        SubmitTick uuid ->
            submitForm model model.tickUi uuid (\m -> { m | tickUi = NoRowUi }) (Api.tickTask Wrote uuid)

        ToggleWaiting uuid blocker ->
            -- The prefill rides in on the message: the row that was clicked
            -- carries its own blocker, so the table never searches for it.
            ( { closedForms | waitingUi = toggleRowUi model.waitingUi uuid blocker }, Cmd.none, None )

        SetWaitingValue uuid v ->
            ( { model | waitingUi = setRowUiValue model.waitingUi uuid v }, Cmd.none, None )

        SubmitWaiting uuid ->
            -- Entering waiting is a PATCH with a blocker (status + waitingOn
            -- together); there is no dedicated bucket verb. Leaving waiting is
            -- `RunAction uuid "next"`, which is why there is no clear request.
            submitForm model model.waitingUi uuid (\m -> { m | waitingUi = NoRowUi }) (Api.setWaiting Wrote uuid)

        ToggleMenu uuid ->
            ( { model
                | menuUi =
                    if model.menuUi == Just uuid then
                        Nothing

                    else
                        Just uuid
                , annotUi = NoRowUi
                , tickUi = NoRowUi
                , waitingUi = NoRowUi
              }
            , Cmd.none
            , None
            )

        DropTask uuid ->
            -- Taskwarrior has no cancel, so a drop is a delete; it stays
            -- recoverable until purge, which is why this needs no confirmation.
            ( { model | busyId = Just uuid, menuUi = Nothing }, Api.dropTask Wrote uuid, None )

        RunAction uuid action ->
            ( { model | busyId = Just uuid, menuUi = Nothing }, actionCmd uuid action, None )

        RunExtra uuid action ->
            -- Not ours to run: the host owns whatever this item means.
            ( { model | menuUi = Nothing }, Cmd.none, Extra action uuid )

        Wrote (Ok ()) ->
            ( model, Cmd.none, Reload )

        Wrote (Err err) ->
            ( { model | busyId = Nothing, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none, None )

        CopyUuid uuid ->
            -- Enter the copying (spinner) stage for this row and fire the
            -- outbound clipboard port. Only one row is ever active.
            ( { model | copyUi = Just ( uuid, Copying ) }, copyUuid uuid, None )

        CopyDone uuid ->
            -- The clipboard write actually resolved: show "copied" and arm the
            -- timed reset. Guard against a stale success from a superseded row.
            if activeCopyUuid model == Just uuid then
                ( { model | copyUi = Just ( uuid, Copied ) }, resetCopyAfter uuid, None )

            else
                ( model, Cmd.none, None )

        CopyReset uuid ->
            if activeCopyUuid model == Just uuid then
                ( { model | copyUi = Nothing }, Cmd.none, None )

            else
                ( model, Cmd.none, None )


{-| Fire a form's write if its input is non-blank, marking the row busy and
closing the form. A blank input is a no-op, not an error: the server would
reject it and the user has simply not typed yet.
-}
submitForm : Model -> RowUi -> String -> (Model -> Model) -> (String -> Cmd Msg) -> ( Model, Cmd Msg, OutMsg )
submitForm model rowUi uuid close toCmd =
    case Maybe.map String.trim (rowUiValueFor rowUi uuid) of
        Just entered ->
            if entered == "" then
                ( model, Cmd.none, None )

            else
                ( close { model | busyId = Just uuid }, toCmd entered, None )

        Nothing ->
            ( model, Cmd.none, None )


{-| Map a row action to its request. Every row write goes through `/api/v1` (the
routes that append to the sidecar event log), so all table activity is recorded.
The wildcard is unreachable — the view only ever emits the five actions above —
so it is a no-op rather than a hidden legacy fallback.
-}
actionCmd : String -> String -> Cmd Msg
actionCmd uuid action =
    case action of
        "done" ->
            Api.completeTask Wrote uuid

        "start" ->
            Api.startTask Wrote uuid

        "stop" ->
            Api.stopTask Wrote uuid

        "someday" ->
            reBucket uuid "someday"

        "next" ->
            reBucket uuid "next"

        _ ->
            Cmd.none


reBucket : String -> String -> Cmd Msg
reBucket uuid status =
    Api.patchTask Wrote uuid (E.object [ ( "status", E.string status ) ])


activeCopyUuid : Model -> Maybe String
activeCopyUuid model =
    Maybe.map Tuple.first model.copyUi


{-| Arm the stage-3 reset: after a short delay fire `CopyReset` for this uuid. -}
resetCopyAfter : String -> Cmd Msg
resetCopyAfter uuid =
    Process.sleep 1300 |> Task.perform (\_ -> CopyReset uuid)


{-| Open the row's form (seeded with `prefill`), or close it when it is already
the open one. The waiting form prefills the current blocker, so opening it on an
already-waiting task is an edit rather than a blank re-entry.
-}
toggleRowUi : RowUi -> String -> String -> RowUi
toggleRowUi rowUi uuid prefill =
    case rowUi of
        RowOpen openId _ ->
            if openId == uuid then
                NoRowUi

            else
                RowOpen uuid prefill

        NoRowUi ->
            RowOpen uuid prefill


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



-- FILTERS


{-| One list's filter state. Pages hold this themselves (the dashboard keeps one
per state chip), so the table stays stateless about which rows it is handed.
-}
type alias Filters =
    { project : Maybe String
    , tag : Maybe String
    , sort : String
    , query : String
    }


defaultFilters : Filters
defaultFilters =
    { project = Nothing, tag = Nothing, sort = defaultSort, query = "" }


{-| Whether anything is narrowing the list — gates the Reset button so it can't
no-op.
-}
filtersActive : Filters -> Bool
filtersActive f =
    f /= defaultFilters


sorts : List String
sorts =
    [ "due", "project", "urgency" ]


defaultSort : String
defaultSort =
    "due"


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


{-| The sort menu's (value, label) pairs, derived from `sorts` so the menu and
the sort-key list can't name different keys.
-}
sortOptions : List ( String, String )
sortOptions =
    List.map (\s -> ( s, sortLabel s )) sorts


sorterFor : String -> (Catalog.Task -> Catalog.Task -> Order)
sorterFor sort =
    case sort of
        "project" ->
            Catalog.sortByProject

        "urgency" ->
            Catalog.sortByUrgency

        _ ->
            Catalog.sortByDue


{-| The rows a list actually shows: project/tag/search applied, then sorted. -}
selectRows : Filters -> Catalog.ProjectOpts -> List String -> List Catalog.Task -> List Catalog.Task
selectRows f opts tags rows =
    rows
        |> Catalog.applyFilters f opts tags
        |> List.sortWith (sorterFor f.sort)


{-| The host's message constructors for the toolbar's five controls. The toolbar
is msg-generic because filter state belongs to the page, not to the table (the
dashboard keeps a separate `Filters` per state chip).
-}
type alias FilterMsgs msg =
    { setQuery : String -> msg
    , setProject : String -> msg
    , setTag : String -> msg
    , setSort : String -> msg
    , reset : msg
    }


{-| The search / project / tag / sort / reset row, assembled once so no page
re-composes it.
-}
filterControls : FilterMsgs msg -> Filters -> Catalog.ProjectOpts -> List String -> Html msg
filterControls msgs f opts tags =
    div [ class "flex flex-wrap items-center gap-4 pb-2" ]
        [ Catalog.searchControl msgs.setQuery f.query
        , Catalog.projectControl msgs.setProject f.project opts
        , Catalog.tagControl msgs.setTag f.tag tags
        , Catalog.sortControl msgs.setSort sortOptions f.sort
        , button
            [ type_ "button"
            , class "input w-auto text-ui py-2 px-3 disabled:opacity-40"
            , onClick msgs.reset
            , disabled (not (filtersActive f))
            ]
            [ text "Reset" ]
        ]



-- VIEW


{-| Per-list menu adjustments. `showNext` hides the "Next" item on a list that is
already the next bucket; `hideSomeday` does the same for a Someday list.
-}
type alias RowOpts =
    { showNext : Bool, hideSomeday : Bool }


defaultRowOpts : RowOpts
defaultRowOpts =
    { showNext = True, hideSomeday = False }


{-| A menu item the table doesn't own. Clicking one yields
`OutMsg (Extra action uuid)`; what it means is the host's business — Ready and
Project detail use it for "Edit…", which opens their own modal.
-}
type alias MenuItem =
    { icon : String, cls : String, label : String, action : String }


type alias Config =
    { rowOpts : RowOpts
    , extraMenuItems : Catalog.Task -> List MenuItem
    }


noExtras : Catalog.Task -> List MenuItem
noExtras _ =
    []


tableView : Config -> Model -> List Catalog.Task -> Html Msg
tableView config model rows =
    table [ class "task-table" ] [ Catalog.keyedRows (rowView config model) rows ]


rowView : Config -> Model -> Catalog.Task -> Html Msg
rowView config model t =
    let
        copyStage =
            model.copyUi
                |> Maybe.andThen
                    (\( uuid, stage ) ->
                        if uuid == t.uuid then
                            Just stage

                        else
                            Nothing
                    )
    in
    Html.tr [ class t.cardClass ]
        ([ td [ class "c-copyid" ]
            [ Catalog.copyIdButton CopyUuid copyStage t ]
         , td [ class "c-desc" ]
            [ div [ class "desc-line" ] [ titleView t ]
            , Catalog.flowCrumb t
            , blockerLine t
            , Catalog.notesView t.notes
            , Catalog.pillsRow t.pills
            , Catalog.annotationsView t.annotations
            ]
         , td [ class "c-meta" ] [ Catalog.rawHtml (String.join " · " t.metaBits) ]
         ]
            ++ (if isClosed t then
                    -- The cells stay, empty, so a closed row lines up with the
                    -- open ones around it.
                    [ td [ class "c-default" ] [], td [ class "c-actions" ] [] ]

                else
                    actionCells config model t
               )
        )


{-| A closed row among open ones — a chain's done step on the Card page. It has
nothing left to start, finish or park, so it gets no actions, and its title is
struck through so it reads as done at a glance. `doneISO` is null on every
pending row.
-}
isClosed : Catalog.Task -> Bool
isClosed t =
    t.doneISO /= Nothing


{-| The row title. A reference card's links to its Card page: the card is where
its annotations and its chain of tasks are read, and a row has room for
neither.
-}
titleView : Catalog.Task -> Html msg
titleView t =
    if isReference t then
        a [ class "desc font-semibold", href (cardHref t.uuid) ] [ text t.desc ]

    else if isClosed t then
        span [ class "desc font-semibold line-through text-fg-2" ] [ text t.desc ]

    else
        span [ class "desc font-semibold" ] [ text t.desc ]


cardHref : String -> String
cardHref uuid =
    "/card.html?id=" ++ uuid


{-| Keyed off the tag, like `isWaiting`. -}
isReference : Catalog.Task -> Bool
isReference t =
    List.member "reference" t.tags


actionCells : Config -> Model -> Catalog.Task -> List (Html Msg)
actionCells config model t =
    let
        busy =
            model.busyId == Just t.uuid
    in
    [ td [ class "c-default" ]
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
            , if model.menuUi == Just t.uuid then
                div [ class "menu-pop" ] (menuItems config busy t)

              else
                text ""
            ]
        , tickForm busy model.tickUi t
        , annotForm busy model.annotUi t
        , waitingForm busy model.waitingUi t
        ]
    ]


{-| Whether a row sits in the waiting bucket. Keyed off the tag, never off
`waitingOn` — the tag is what the buckets are built from, and the field is only
kept in step with it (cleared when the tag comes off).
-}
isWaiting : Catalog.Task -> Bool
isWaiting t =
    List.member "waiting" t.tags


{-| Who a waiting row is blocked on, under the title. The only per-row fact the
pills can't carry (the blocker is a name, not a category), and the reason the
Waiting page reads at a glance.
-}
blockerLine : Catalog.Task -> Html msg
blockerLine t =
    case ( isWaiting t, t.waitingOn ) of
        ( True, Just who ) ->
            div [ class "blocker-line text-caption text-fg-2" ] [ text ("Waiting on: " ++ who) ]

        _ ->
            text ""


{-| The actions available inside a row's popover menu. Order mirrors the old
inline layout: Next, Start/Stop, Someday, Waiting, then the two form-openers,
then the host's own items, then Done and Drop.
-}
menuItems : Config -> Bool -> Catalog.Task -> List (Html Msg)
menuItems config busy t =
    let
        opts =
            config.rowOpts
    in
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
                (ToggleWaiting t.uuid (Maybe.withDefault "" t.waitingOn))
            , menuBtn busy "clock" "tick-toggle" "Tickler…" (ToggleTick t.uuid)
            ]
        , [ menuBtn busy "edit" "annot-toggle" "Note…" (ToggleAnnot t.uuid) ]
        , List.map (\i -> menuBtn busy i.icon i.cls i.label (RunExtra t.uuid i.action)) (config.extraMenuItems t)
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
after the menu closes.
-}
tickForm : Bool -> RowUi -> Catalog.Task -> Html Msg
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
item, prefilled with the task's current blocker when it has one. Like `tickForm`
it lives outside the popover so it survives the menu closing.

Submitting parks the task in the waiting bucket; the blocker is `required`
because the server rejects a blank one.
-}
waitingForm : Bool -> RowUi -> Catalog.Task -> Html Msg
waitingForm busy waitingUi t =
    form
        [ class "waiting-form"
        , hidden (rowUiValueFor waitingUi t.uuid == Nothing)
        , onSubmit (SubmitWaiting t.uuid)
        ]
        [ input
            [ class "input waiting-input"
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
annotForm : Bool -> RowUi -> Catalog.Task -> Html Msg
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
