-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

port module Flow exposing (main)

{-| The Flow board: one project's staged tickets, grouped by flow stage.

The bucket pages answer "what do I do today"; this one answers "where is each
ticket of this project". Rows come from `GET /api/v1/flow?project=`, which sends
one column per stage — empty ones too, so the board's shape never depends on
what happens to be in flight. The page keeps no copy of the stage list: groups
render in the order the columns arrive, and the stage after one is read from
the payload's `flowStages`.

The header above the board is the whole project's progress, whatever card
narrows it, and counts the open tasks with no stage as not started.

The board has two layouts: a list (one table, a row group per stage) and
swimlanes (one lane per stage). Either layout folds a stage away: a list
group collapses in place to its header, while a lane leaves the board for the
dock above it, so the lanes left take its width. The project, the card filter,
the layout and the folded stages all live in the address bar (`?project=`,
`&card=`, `&view=lanes`, `&fold=<stage>` once per stage), the last three
through the `pushQuery` port, so a refresh or a copied link reopens the same
board.

-}

import Api
import Browser
import Catalog
import Html exposing (Html, a, button, div, h1, h2, li, ol, p, section, span, table, tbody, td, text, th, tr, ul)
import Html.Attributes exposing (attribute, class, classList, colspan, disabled, href, style, title, type_)
import Html.Events exposing (onClick)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Ui
import Url



-- MODEL


type alias Ticket =
    { task : Catalog.Task
    , blocked : Bool
    , cardUuid : Maybe String
    }


type alias Column =
    { stage : String
    , tickets : List Ticket
    }


type alias Card =
    { uuid : String
    , desc : String
    , count : Int
    }


type alias FlowProject =
    { name : String
    , count : Int
    }


type alias Progress =
    { total : Int
    , stages : List StageProgress
    , unstaged : List ProgressEntry
    }


type alias StageProgress =
    { stage : String
    , tasks : List ProgressEntry
    }


type alias ProgressEntry =
    { uuid : String
    , description : String
    , mr : Maybe MergeRequest
    }


{-| A ticket's MR. The approval counts are absent once the ticket is done or
when GitLab could not be read. -}
type alias MergeRequest =
    { url : String
    , approvals : Maybe Approvals
    }


type alias Approvals =
    { required : Int
    , left : Int
    }


type alias Payload =
    { flowStages : List String
    , projects : List FlowProject
    , progress : Maybe Progress
    , cards : List Card
    , columns : List Column
    }


type alias Query =
    { project : Maybe String
    , card : Maybe String
    , view : View
    , folded : List String
    }


type View
    = ListView
    | LanesView


type alias State =
    { query : Query
    , payload : Payload
    , busyId : Maybe String
    , banner : Maybe Ui.Banner
    , openStage : Maybe String
    }


type Model
    = Loading Query
    | Failed String
    | Loaded State


type alias Flags =
    { search : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    let
        query =
            queryFrom flags.search
    in
    ( Loading query, fetch query )


queryFrom : String -> Query
queryFrom search =
    let
        params =
            search
                |> String.dropLeft 1
                |> String.split "&"
                |> List.filterMap
                    (\pair ->
                        case String.split "=" pair of
                            [ key, value ] ->
                                Just ( key, Maybe.withDefault value (Url.percentDecode value) )

                            _ ->
                                Nothing
                    )

        values key =
            params |> List.filter (\( k, _ ) -> k == key) |> List.map Tuple.second

        param key =
            List.head (values key)
    in
    { project = param "project" |> Maybe.andThen nonEmpty
    , card = param "card" |> Maybe.andThen nonEmpty
    , view = viewFrom (param "view")
    , folded = values foldParam |> List.filterMap nonEmpty
    }


viewFrom : Maybe String -> View
viewFrom raw =
    if raw == Just lanesParam then
        LanesView

    else
        ListView


lanesParam : String
lanesParam =
    "lanes"


foldParam : String
foldParam =
    "fold"


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw



-- PORTS


port pushQuery : String -> Cmd msg



-- UPDATE


type Msg
    = GotBoard (Result Http.Error Payload)
    | SetCard String
    | Advance String String
    | Advanced (Result Http.Error ())
    | ToggleStage String
    | SetView View
    | ToggleFold String


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotBoard (Ok payload), Loading query ) ->
            ( Loaded { query = query, payload = payload, busyId = Nothing, banner = Nothing, openStage = Nothing }, Cmd.none )

        ( GotBoard (Err err), Loading _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( GotBoard (Ok payload), Loaded state ) ->
            ( Loaded { state | payload = payload, busyId = Nothing }, Cmd.none )

        ( GotBoard (Err err), Loaded state ) ->
            ( withBanner state (Api.httpErrorLabel err), Cmd.none )

        ( ToggleStage stage, Loaded state ) ->
            ( Loaded
                { state
                    | openStage =
                        if state.openStage == Just stage then
                            Nothing

                        else
                            Just stage
                }
            , Cmd.none
            )

        ( SetCard raw, Loaded state ) ->
            let
                query =
                    state.query

                next =
                    { query | card = nonEmpty raw }
            in
            ( Loaded { state | query = next, banner = Nothing }
            , Cmd.batch [ pushQuery (queryFor next), fetch next ]
            )

        ( SetView layout, Loaded state ) ->
            let
                query =
                    state.query

                next =
                    { query | view = layout }
            in
            ( Loaded { state | query = next }, pushQuery (queryFor next) )

        ( ToggleFold stage, Loaded state ) ->
            let
                query =
                    state.query

                next =
                    { query | folded = toggled stage query.folded }
            in
            ( Loaded { state | query = next }, pushQuery (queryFor next) )

        ( Advance uuid stage, Loaded state ) ->
            ( Loaded { state | busyId = Just uuid, banner = Nothing }
            , Api.setFlowStage Advanced uuid stage
            )

        ( Advanced (Ok ()), Loaded state ) ->
            ( model, fetch state.query )

        ( Advanced (Err err), Loaded state ) ->
            ( withBanner state (Api.httpErrorLabel err), Cmd.none )

        _ ->
            ( model, Cmd.none )


toggled : String -> List String -> List String
toggled item items =
    if List.member item items then
        List.filter ((/=) item) items

    else
        items ++ [ item ]


withBanner : State -> String -> Model
withBanner state message =
    Loaded { state | busyId = Nothing, banner = Just (Ui.warn message) }


{-| Only the page reads the view and the folds, so `fetch` sends `boardParams` alone. -}
queryFor : Query -> String
queryFor query =
    encodeQuery (boardParams query ++ viewParams query.view ++ List.map (\stage -> foldParam ++ "=" ++ Url.percentEncode stage) query.folded)


boardParams : Query -> List String
boardParams query =
    List.filterMap identity
        [ query.project |> Maybe.map (\name -> "project=" ++ Url.percentEncode name)
        , query.card |> Maybe.map (\uuid -> "card=" ++ Url.percentEncode uuid)
        ]


viewParams : View -> List String
viewParams layout =
    case layout of
        ListView ->
            []

        LanesView ->
            [ "view=" ++ lanesParam ]


encodeQuery : List String -> String
encodeQuery params =
    if List.isEmpty params then
        ""

    else
        "?" ++ String.join "&" params



-- HTTP


fetch : Query -> Cmd Msg
fetch query =
    Api.getTasks GotBoard payloadDecoder ("/api/v1/flow" ++ encodeQuery (boardParams query))


payloadDecoder : D.Decoder Payload
payloadDecoder =
    D.succeed Payload
        |> required "flowStages" (D.list D.string)
        |> required "projects" (D.list flowProjectDecoder)
        |> required "progress" (D.nullable progressDecoder)
        |> required "cards" (D.list cardDecoder)
        |> required "columns" (D.list columnDecoder)


flowProjectDecoder : D.Decoder FlowProject
flowProjectDecoder =
    D.map2 FlowProject
        (D.field "name" D.string)
        (D.field "count" D.int)


progressDecoder : D.Decoder Progress
progressDecoder =
    D.map3 Progress
        (D.field "total" D.int)
        (D.field "stages"
            (D.list
                (D.map2 StageProgress
                    (D.field "stage" D.string)
                    (D.field "tasks" (D.list progressEntryDecoder))
                )
            )
        )
        (D.field "unstaged" (D.list progressEntryDecoder))


progressEntryDecoder : D.Decoder ProgressEntry
progressEntryDecoder =
    D.map3 ProgressEntry
        (D.field "uuid" D.string)
        (D.field "description" D.string)
        (D.maybe (D.field "mr" mergeRequestDecoder))


mergeRequestDecoder : D.Decoder MergeRequest
mergeRequestDecoder =
    D.map2 MergeRequest
        (D.field "url" D.string)
        (D.maybe
            (D.map2 Approvals
                (D.field "approvalsRequired" D.int)
                (D.field "approvalsLeft" D.int)
            )
        )


cardDecoder : D.Decoder Card
cardDecoder =
    D.map3 Card
        (D.field "uuid" D.string)
        (D.field "desc" D.string)
        (D.field "count" D.int)


columnDecoder : D.Decoder Column
columnDecoder =
    D.map2 Column
        (D.field "stage" D.string)
        (D.field "tasks" (D.list ticketDecoder))


{-| A board row is a catalog row plus the two fields only the board sends. -}
ticketDecoder : D.Decoder Ticket
ticketDecoder =
    D.map3 Ticket
        Catalog.taskDecoder
        (D.field "blocked" D.bool)
        (D.field "cardUuid" (D.nullable D.string))



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading _ ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            case state.query.project of
                Just project ->
                    boardView state project

                Nothing ->
                    pickerView state.payload.projects


pickerView : List FlowProject -> Html Msg
pickerView projects =
    div [ class "stack" ]
        [ h1 [] [ text "Flow" ]
        , if List.isEmpty projects then
            p [ class "flow-empty js-flow-no-projects" ] [ text "No project has open flow work." ]

          else
            ul [ class "stack js-flow-projects" ] (List.map projectEntry projects)
        ]


projectEntry : FlowProject -> Html Msg
projectEntry project =
    li []
        [ a [ class "js-flow-project", href (boardHref project.name) ] [ text project.name ]
        , span [ class "text-caption text-fg-2" ] [ text (" " ++ ticketCountLabel project.count) ]
        ]


boardHref : String -> String
boardHref project =
    "/flow.html?project=" ++ Url.percentEncode project


boardView : State -> String -> Html Msg
boardView state project =
    div [ class "stack" ]
        [ h1 [ class "js-flow-title" ] [ text project ]
        , toolbarView state
        , state.payload.progress |> Maybe.map (progressView state.openStage) |> Maybe.withDefault (text "")
        , case state.banner of
            Just b ->
                Ui.bannerView b

            Nothing ->
                Ui.hiddenBannerView
        , case state.query.view of
            ListView ->
                table [ class "flow-board js-flow-board" ]
                    (List.map (stageGroupView state) state.payload.columns)

            LanesView ->
                lanesView state
        ]


isFolded : State -> Column -> Bool
isFolded state column =
    List.member column.stage state.query.folded


{-| A folded lane leaves the grid for the dock, so the lanes left share its
width; the dock keeps the board's stage order. -}
lanesView : State -> Html Msg
lanesView state =
    let
        ( docked, open ) =
            List.partition (isFolded state) state.payload.columns
    in
    div [ class "stack" ]
        [ if List.isEmpty docked then
            text ""

          else
            ul [ class "flow-dock js-flow-dock", attribute "aria-label" "Minimized stages" ]
                (List.map dockEntry docked)
        , div [ class "flow-lanes js-flow-board" ]
            (List.map (stageLaneView state) open)
        ]


dockEntry : Column -> Html Msg
dockEntry column =
    li []
        [ button
            [ class "flow-dock-chip js-flow-dock-stage"
            , type_ "button"
            , attribute "data-stage" column.stage
            , title ("Restore " ++ column.stage)
            , onClick (ToggleFold column.stage)
            ]
            [ text column.stage
            , span [ class "flow-count js-flow-count" ] [ text (String.fromInt (List.length column.tickets)) ]
            ]
        ]


isClosed : Ticket -> Bool
isClosed ticket =
    ticket.task.doneISO /= Nothing


toolbarView : State -> Html Msg
toolbarView state =
    div [ class "toolbar" ]
        [ a [ class "btn ghost js-flow-all-projects", href "/flow.html" ] [ Ui.icon "arrow-left", text "All projects" ]
        , viewToggle state.query.view
        , Catalog.selectControl "card"
            SetCard
            (( "", "All cards" ) :: List.map cardOption state.payload.cards)
            (selectedCard state)
        , span [ class "text-caption text-fg-2 js-flow-total" ]
            [ text (ticketCountLabel (List.sum (List.map (List.length << .tickets) state.payload.columns))) ]
        ]


viewToggle : View -> Html Msg
viewToggle current =
    div [ class "flow-view-toggle js-flow-view", attribute "role" "group", attribute "aria-label" "view" ]
        (List.map
            (\( layout, label ) ->
                button
                    [ class "btn ghost"
                    , classList [ ( "is-active", layout == current ) ]
                    , type_ "button"
                    , attribute "aria-pressed" (boolAttribute (layout == current))
                    , onClick (SetView layout)
                    ]
                    [ text label ]
            )
            [ ( ListView, "List" ), ( LanesView, "Swimlanes" ) ]
        )


boolAttribute : Bool -> String
boolAttribute flag =
    if flag then
        "true"

    else
        "false"


{-| The option to show as chosen. `?card=` may hold a uuid prefix (the server
filters by prefix), while the options carry full uuids, so match by prefix.
-}
selectedCard : State -> String
selectedCard state =
    case state.query.card of
        Just prefix ->
            state.payload.cards
                |> List.filter (\card -> String.startsWith prefix card.uuid)
                |> List.head
                |> Maybe.map .uuid
                |> Maybe.withDefault prefix

        Nothing ->
            ""


cardOption : Card -> ( String, String )
cardOption card =
    ( card.uuid, card.desc ++ " (" ++ String.fromInt card.count ++ ")" )


ticketCountLabel : Int -> String
ticketCountLabel n =
    String.fromInt n
        ++ (if n == 1 then
                " ticket"

            else
                " tickets"
           )


progressView : Maybe String -> Progress -> Html Msg
progressView openStage progress =
    section [ class "flow-progress js-flow-progress" ]
        [ p [ class "flow-progress-summary js-flow-progress-summary" ] [ text (progressSummary progress) ]
        , div [ class "flow-progress-bar", attribute "role" "img", attribute "aria-label" (progressSummary progress) ]
            (unstagedSegment progress.unstaged
                :: List.indexedMap (stageSegment (List.length progress.stages)) progress.stages
            )
        , ul [ class "flow-progress-legend" ]
            (List.indexedMap (stageChip openStage (List.length progress.stages)) progress.stages)
        , openStageView openStage progress.stages
        , unstagedView progress.unstaged
        ]


{-| The last stage is the one that completes a task, so it is what counts as done. -}
progressSummary : Progress -> String
progressSummary progress =
    case List.head (List.reverse progress.stages) of
        Just last ->
            let
                done =
                    List.length last.tasks
            in
            String.fromInt done
                ++ " of "
                ++ String.fromInt progress.total
                ++ " "
                ++ last.stage
                ++ " ("
                ++ String.fromInt (percentOf progress.total done)
                ++ "%)"

        Nothing ->
            ticketCountLabel progress.total


percentOf : Int -> Int -> Int
percentOf total part =
    if total == 0 then
        0

    else
        round (100 * toFloat part / toFloat total)


segment : List (Html.Attribute msg) -> Int -> String -> Html msg
segment attrs count label =
    if count == 0 then
        text ""

    else
        span
            ([ class "flow-progress-segment js-flow-segment"
             , style "flex-grow" (String.fromInt count)
             , title (label ++ ": " ++ String.fromInt count)
             ]
                ++ attrs
            )
            [ text (String.fromInt count) ]


unstagedSegment : List ProgressEntry -> Html msg
unstagedSegment unstaged =
    segment [ class "is-unstaged" ] (List.length unstaged) "missing flow stage"


stageSegment : Int -> Int -> StageProgress -> Html msg
stageSegment stageCount index stage =
    segment [ attribute "data-stage" stage.stage, style "background" (stageColor stageCount index) ]
        (List.length stage.tasks)
        stage.stage


{-| The stages are the user's, so a stage's colour comes from its position,
not its name: the `--stage-N` palette in turn, and success for the last. -}
stageColor : Int -> Int -> String
stageColor stageCount index =
    if index == stageCount - 1 then
        "var(--color-success)"

    else
        "var(--stage-" ++ String.fromInt (modBy stagePaletteSize index) ++ ")"


stagePaletteSize : Int
stagePaletteSize =
    6


{-| A stage's chip toggles its ticket list. The list opens below the whole
row rather than under the chip, so the chips never move between clicks. -}
stageChip : Maybe String -> Int -> Int -> StageProgress -> Html Msg
stageChip openStage stageCount index stage =
    li []
        [ button
            [ class "flow-progress-chip js-flow-progress-stage"
            , classList [ ( "is-open", openStage == Just stage.stage ) ]
            , type_ "button"
            , attribute "data-stage" stage.stage
            , attribute "aria-expanded"
                (if openStage == Just stage.stage then
                    "true"

                 else
                    "false"
                )
            , onClick (ToggleStage stage.stage)
            ]
            [ span [ class "flow-progress-swatch", style "background" (stageColor stageCount index) ] []
            , text stage.stage
            , span [ class "flow-count js-flow-progress-count" ] [ text (String.fromInt (List.length stage.tasks)) ]
            ]
        ]


openStageView : Maybe String -> List StageProgress -> Html msg
openStageView openStage stages =
    case openStage |> Maybe.andThen (\open -> List.head (List.filter (\s -> s.stage == open) stages)) of
        Just stage ->
            div [ class "flow-progress-panel js-flow-progress-tickets", attribute "data-stage" stage.stage ]
                [ if List.isEmpty stage.tasks then
                    p [ class "flow-progress-none" ] [ text ("Nothing at " ++ stage.stage ++ ".") ]

                  else
                    progressEntries stage.tasks
                ]

        Nothing ->
            text ""


unstagedView : List ProgressEntry -> Html msg
unstagedView unstaged =
    if List.isEmpty unstaged then
        text ""

    else
        div [ class "flow-progress-unstaged js-flow-unstaged" ]
            [ p [ class "flow-progress-unstaged-title" ]
                [ text ("Missing flow stage: " ++ String.fromInt (List.length unstaged) ++ " not started") ]
            , progressEntries unstaged
            ]


progressEntries : List ProgressEntry -> Html msg
progressEntries entries =
    ol [ class "flow-progress-entries" ]
        (List.map
            (\entry ->
                li []
                    ([ span [ class "flow-ticket-id" ] [ text (String.left 8 entry.uuid) ], text (" " ++ entry.description) ]
                        ++ (entry.mr |> Maybe.map mergeRequestView |> Maybe.withDefault [])
                    )
            )
            entries
        )


mergeRequestView : MergeRequest -> List (Html msg)
mergeRequestView mr =
    [ text " "
    , a [ class "flow-progress-mr js-flow-mr", href mr.url, Html.Attributes.target "_blank", Html.Attributes.rel "noopener" ] [ text "MR" ]
    , mr.approvals |> Maybe.map approvalsBadge |> Maybe.withDefault (text "")
    ]


approvalsBadge : Approvals -> Html msg
approvalsBadge approvals =
    if approvals.left == 0 then
        span [ class "pill success js-flow-approvals" ] [ text "approved" ]

    else
        span [ class "pill warning js-flow-approvals" ]
            [ text (String.fromInt approvals.left ++ " of " ++ String.fromInt approvals.required ++ " approvals left") ]


stageGroupView : State -> Column -> Html Msg
stageGroupView state column =
    let
        next =
            stageAfter column.stage state.payload.flowStages

        folded =
            isFolded state column
    in
    tbody
        [ class "flow-group js-flow-group"
        , classList [ ( "is-folded", folded ) ]
        , attribute "data-stage" column.stage
        ]
        (tr [ class "flow-group-head" ]
            [ th [ colspan rowCellCount ]
                [ button
                    [ class "flow-fold js-flow-fold"
                    , type_ "button"
                    , attribute "aria-expanded" (boolAttribute (not folded))
                    , onClick (ToggleFold column.stage)
                    ]
                    [ Ui.icon
                        (if folded then
                            "chevron-right"

                         else
                            "chevron-down"
                        )
                    , h2 [ class "flow-group-title js-flow-stage" ] [ text column.stage ]
                    , span [ class "flow-count js-flow-count" ] [ text (String.fromInt (List.length column.tickets)) ]
                    ]
                ]
            ]
            :: (if folded then
                    []

                else if List.isEmpty column.tickets then
                    [ tr [] [ td [ class "flow-empty", colspan rowCellCount ] [ text "Nothing here." ] ] ]

                else
                    List.map (ticketRow state next) column.tickets
               )
        )


rowCellCount : Int
rowCellCount =
    3


stageLaneView : State -> Column -> Html Msg
stageLaneView state column =
    let
        next =
            stageAfter column.stage state.payload.flowStages
    in
    section [ class "flow-lane js-flow-group", attribute "data-stage" column.stage ]
        [ Html.header [ class "flow-lane-head" ]
            [ h2 [ class "flow-lane-title js-flow-stage" ] [ text column.stage ]
            , span [ class "flow-count js-flow-count" ] [ text (String.fromInt (List.length column.tickets)) ]
            , button
                [ class "btn ghost icon-btn flow-minimize js-flow-fold"
                , type_ "button"
                , title ("Minimize " ++ column.stage)
                , attribute "aria-label" ("Minimize " ++ column.stage)
                , onClick (ToggleFold column.stage)
                ]
                [ Ui.icon "chevron-up" ]
            ]
        , if List.isEmpty column.tickets then
            p [ class "flow-empty" ] [ text "Nothing here." ]

          else
            ol [ class "flow-tiles" ] (List.map (ticketTile state next) column.tickets)
        ]


{-| The stage an Advance moves a ticket to; the last stage has nowhere to go. -}
stageAfter : String -> List String -> Maybe String
stageAfter stage stages =
    case stages of
        [] ->
            Nothing

        s :: rest ->
            if s == stage then
                List.head rest

            else
                stageAfter stage rest


ticketRow : State -> Maybe String -> Ticket -> Html Msg
ticketRow state next ticket =
    tr
        [ class "flow-row js-flow-row"
        , classList [ ( "is-done", isClosed ticket ), ( "is-blocked", ticket.blocked ) ]
        , attribute "data-uuid" ticket.task.uuid
        ]
        [ td [ class "flow-row-ticket" ] [ ticketTitle ticket, ticketMeta state ticket ]
        , td [ class "flow-row-status" ] [ blockedBadge ticket ]
        , td [ class "flow-row-action" ] [ ticketAction state next ticket ]
        ]


ticketTile : State -> Maybe String -> Ticket -> Html Msg
ticketTile state next ticket =
    li
        [ class "flow-tile js-flow-row"
        , classList [ ( "is-done", isClosed ticket ), ( "is-blocked", ticket.blocked ) ]
        , attribute "data-uuid" ticket.task.uuid
        ]
        [ ticketTitle ticket
        , ticketMeta state ticket
        , blockedBadge ticket
        , ticketAction state next ticket
        ]


{-| The ticket's own page, for its annotations; the card link in the meta row
opens the card it hangs off. -}
ticketTitle : Ticket -> Html msg
ticketTitle ticket =
    a [ class "flow-ticket-title desc js-flow-ticket", href ("/card.html?id=" ++ ticket.task.uuid) ] [ text ticket.task.desc ]


ticketMeta : State -> Ticket -> Html msg
ticketMeta state ticket =
    div [ class "flow-ticket-meta" ]
        [ span [ class "flow-ticket-id" ] [ text ticket.task.shortUuid ]
        , projectChip ticket.task.project
        , cardLink state.payload.cards ticket.cardUuid
        ]


ticketAction : State -> Maybe String -> Ticket -> Html Msg
ticketAction state next ticket =
    if isClosed ticket then
        text ""

    else
        advanceButton state.busyId next ticket.task.uuid


projectChip : Maybe String -> Html msg
projectChip project =
    case project of
        Just name ->
            span [ class "pill project" ] [ text name ]

        Nothing ->
            text ""


{-| The card a ticket hangs off. A parent the server did not list as a card (it
names no task) gets no link, since there is no card page to open. -}
cardLink : List Card -> Maybe String -> Html msg
cardLink cards cardUuid =
    case cardUuid |> Maybe.andThen (\uuid -> List.head (List.filter (\c -> c.uuid == uuid) cards)) of
        Just card ->
            -- The name truncates in a narrow row; the title keeps it readable.
            a [ class "flow-ticket-card js-flow-card", href ("/card.html?id=" ++ card.uuid), title card.desc ] [ text card.desc ]

        Nothing ->
            text ""


blockedBadge : Ticket -> Html msg
blockedBadge ticket =
    if ticket.blocked then
        span [ class "pill warn js-flow-blocked" ]
            [ text ("Blocked on " ++ Maybe.withDefault "someone" ticket.task.waitingOn) ]

    else
        text ""


advanceButton : Maybe String -> Maybe String -> String -> Html Msg
advanceButton busyId next uuid =
    case next of
        Just stage ->
            button
                [ class "btn ghost flow-advance js-flow-advance"
                , type_ "button"
                , disabled (busyId == Just uuid)
                , onClick (Advance uuid stage)
                ]
                [ Ui.icon "arrow-right", text ("Advance to " ++ stage) ]

        Nothing ->
            text ""


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
