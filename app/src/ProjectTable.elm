-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module ProjectTable exposing
    ( Project, NextAction, Buckets, projectDecoder
    , Config, Action, linkAction, buttonAction
    , tableView
    , Column(..), columns, defaultColumns, columnLabel
    , SortKey(..), Sort, defaultSort, toggleSort
    , GridConfig, gridView
    , statusLabel, projectHref
    )

{-| The project table: the row shape `GET /api/v1/projects` returns and its two
renderers.

  - `tableView`, the flat list the Weekly review's two project panels show, each
    row with the host's action buttons.
  - `gridView`, the Projects page's tree grid: sortable column headers, a
    column set the host picks, and subprojects nested under their parent.

A **sibling** of `CatalogTable`, not a reuse of it: a project is not a
`Catalog.Task` (no uuid, no due date, no GTD bucket), so the row shape and the
sorters are its own. What it does share is the visual language —
`table.task-table`, the same cells, the same pills.

This module holds **no state**: which columns show, the sort, which parents are
collapsed and every row action are the host's, supplied through the configs,
which is why the module is msg-generic like `Catalog` rather than an embedded
component with its own `Msg`.

-}

import Html exposing (Html, a, button, div, span, table, td, text, th, thead, tr)
import Html.Attributes exposing (attribute, class, classList, href, style, type_)
import Html.Events exposing (onClick)
import Html.Keyed
import Iso8601
import Json.Decode as D
import Json.Decode.Pipeline exposing (optional, required)
import Set exposing (Set)
import Time
import Ui



-- ROWS


type alias NextAction =
    { id : String, title : String }


type alias Buckets =
    { inbox : Int
    , next : Int
    , waiting : Int
    , someday : Int
    , reference : Int
    , tickler : Int
    }


type alias Project =
    { id : String
    , name : String
    , status : String
    , outcome : Maybe String
    , stuck : Bool
    , reviewDue : Bool
    , nextAction : Maybe NextAction
    , reviewCadenceDays : Maybe Int
    , lastReviewedAt : Maybe String
    , openTasks : Int
    , buckets : Buckets
    }


{-| The open-work counts are on `GET /api/v1/projects` rows only; the Weekly
review's rows leave them out, and they decode as none. -}
projectDecoder : D.Decoder Project
projectDecoder =
    D.succeed Project
        |> required "id" D.string
        |> required "name" D.string
        |> required "status" D.string
        |> required "outcome" (D.nullable D.string)
        |> required "stuck" D.bool
        |> optional "reviewDue" D.bool False
        |> required "nextAction" (D.nullable nextActionDecoder)
        |> required "reviewCadenceDays" (D.nullable D.int)
        |> required "lastReviewedAt" (D.nullable D.string)
        |> optional "openTasks" D.int 0
        |> optional "buckets" bucketsDecoder noBuckets


nextActionDecoder : D.Decoder NextAction
nextActionDecoder =
    D.map2 NextAction
        (D.field "id" D.string)
        (D.field "title" D.string)


bucketsDecoder : D.Decoder Buckets
bucketsDecoder =
    D.succeed Buckets
        |> required "inbox" D.int
        |> required "next" D.int
        |> required "waiting" D.int
        |> required "someday" D.int
        |> required "reference" D.int
        |> required "tickler" D.int


noBuckets : Buckets
noBuckets =
    Buckets 0 0 0 0 0 0


statusLabel : String -> String
statusLabel status =
    case status of
        "active" ->
            "Active"

        "on_hold" ->
            "On hold"

        "completed" ->
            "Completed"

        "dropped" ->
            "Dropped"

        _ ->
            status


projectHref : String -> String
projectHref id =
    "/project.html?project=" ++ id



-- FLAT TABLE (the Weekly review)


type Action msg
    = ActionLink String String
    | ActionButton String msg


linkAction : String -> String -> Action msg
linkAction =
    ActionLink


buttonAction : String -> msg -> Action msg
buttonAction =
    ActionButton


type alias Config msg =
    { rowActions : Project -> List (Action msg) }


tableView : Config msg -> List Project -> Html msg
tableView config rows =
    table [ class "task-table project-table" ]
        [ Html.Keyed.node "tbody" [] (List.map (\p -> ( p.id, rowView config p )) rows) ]


rowView : Config msg -> Project -> Html msg
rowView config p =
    tr [ class "project-row" ]
        [ td [ class "c-desc" ]
            [ div [ class "desc-line" ] [ span [ class "desc font-semibold" ] [ text p.name ] ]
            , div [ class "mt-1" ] [ span [ class "tags" ] (pills p) ]
            ]
        , td [ class "c-outcome text-fg-2" ]
            [ text (Maybe.withDefault "No outcome yet." p.outcome) ]
        , td [ class "c-next" ] [ flatNextCell p ]
        , td [ class "c-actions" ]
            [ div [ class "actions" ] (List.map actionView (config.rowActions p)) ]
        ]


pills : Project -> List (Html msg)
pills p =
    span [ class "pill" ] [ text p.status ]
        :: (if p.stuck then
                [ span [ class "pill warn" ] [ text "stuck" ] ]

            else
                []
           )


flatNextCell : Project -> Html msg
flatNextCell p =
    case p.nextAction of
        Just next ->
            span [ class "next-action" ] [ text next.title ]

        Nothing ->
            span [ class "text-fg-2" ] [ text "—" ]


actionView : Action msg -> Html msg
actionView action =
    case action of
        ActionLink label target ->
            a [ class "btn ghost", href target ] [ text label ]

        ActionButton label msg ->
            button [ class "btn ghost", type_ "button", onClick msg ] [ text label ]



-- GRID (the Projects page)


{-| The columns a host may show beside the project name, which always shows. -}
type Column
    = Status
    | Outcome
    | NextActionColumn
    | Open
    | Cadence
    | LastReview


columns : List Column
columns =
    [ Status, Outcome, NextActionColumn, Open, Cadence, LastReview ]


defaultColumns : List Column
defaultColumns =
    [ Status, Outcome ]


columnLabel : Column -> String
columnLabel column =
    case column of
        Status ->
            "Status"

        Outcome ->
            "Outcome"

        NextActionColumn ->
            "Next action"

        Open ->
            "Open"

        Cadence ->
            "Cadence"

        LastReview ->
            "Last review"


type SortKey
    = ByName
    | ByColumn Column


type alias Sort =
    { key : SortKey, descending : Bool }


defaultSort : Sort
defaultSort =
    { key = ByName, descending = False }


toggleSort : SortKey -> Sort -> Sort
toggleSort key sort =
    if sort.key == key then
        { sort | descending = not sort.descending }

    else
        { key = key, descending = False }


type alias GridConfig msg =
    { columns : List Column
    , sort : Sort
    , tree : Bool
    , collapsed : Set String
    , now : Maybe Time.Posix
    , onSort : SortKey -> msg
    , onToggle : String -> msg
    , rowActions : Project -> List (Html msg)
    }


{-| `label` is the part of the name below the parent the row sits under. -}
type alias GridRow =
    { project : Project, depth : Int, label : String, children : Int }


gridView : GridConfig msg -> List Project -> Html msg
gridView config projects =
    table [ class "task-table project-table project-grid" ]
        [ thead []
            [ tr []
                (headCell config ByName "Project"
                    :: List.map (\c -> headCell config (ByColumn c) (columnLabel c)) config.columns
                    ++ [ th [ class "c-actions" ] [ span [ class "sr-only" ] [ text "Actions" ] ] ]
                )
            ]
        , Html.Keyed.node "tbody"
            []
            (List.map (\r -> ( r.project.id, gridRowView config r )) (arrange config projects))
        ]


headCell : GridConfig msg -> SortKey -> String -> Html msg
headCell config key label =
    let
        current =
            config.sort.key == key

        ( arrow, ariaSort ) =
            if not current then
                ( "", "none" )

            else if config.sort.descending then
                ( " ↑", "descending" )

            else
                ( " ↓", "ascending" )
    in
    th [ attribute "aria-sort" ariaSort, class (headClass key) ]
        [ button [ type_ "button", class "sort-head", classList [ ( "is-sorted", current ) ], onClick (config.onSort key) ]
            [ text (label ++ arrow) ]
        ]


headClass : SortKey -> String
headClass key =
    case key of
        ByColumn c ->
            if isNumeric c then
                "c-num"

            else
                ""

        ByName ->
            "c-desc"


isNumeric : Column -> Bool
isNumeric column =
    List.member column [ Open, Cadence, LastReview ]


arrange : GridConfig msg -> List Project -> List GridRow
arrange config projects =
    let
        cmp =
            sorterFor config.sort
    in
    if not config.tree then
        List.sortWith cmp projects
            |> List.map (\p -> { project = p, depth = 0, label = p.id, children = 0 })

    else
        let
            ids =
                Set.fromList (List.map .id projects)

            childrenOf parent =
                projects
                    |> List.filter (\p -> nearestAncestor ids p.id == parent)
                    |> List.sortWith cmp

            walk depth parent p =
                let
                    kids =
                        childrenOf (Just p.id)

                    shown =
                        if Set.member p.id config.collapsed then
                            []

                        else
                            List.concatMap (walk (depth + 1) (Just p.id)) kids
                in
                { project = p, depth = depth, label = below parent p.id, children = List.length kids } :: shown
        in
        List.concatMap (walk 0 Nothing) (childrenOf Nothing)


nearestAncestor : Set String -> String -> Maybe String
nearestAncestor ids name =
    ancestors name |> List.filter (\a -> Set.member a ids) |> List.head


{-| `a.b.c` → `[ "a.b", "a" ]`, nearest first. -}
ancestors : String -> List String
ancestors name =
    let
        parts =
            String.split "." name
    in
    List.range 1 (List.length parts - 1)
        |> List.reverse
        |> List.map (\n -> String.join "." (List.take n parts))


below : Maybe String -> String -> String
below parent id =
    case parent of
        Just p ->
            String.dropLeft (String.length p + 1) id

        Nothing ->
            id


sorterFor : Sort -> Project -> Project -> Order
sorterFor sort a b =
    let
        primary =
            case sort.key of
                ByName ->
                    compare (String.toLower a.id) (String.toLower b.id)

                ByColumn column ->
                    compareBy column a b

        directed =
            if sort.descending then
                flipOrder primary

            else
                primary
    in
    if directed == EQ then
        compare (String.toLower a.id) (String.toLower b.id)

    else
        directed


{-| Each column's natural order, the one a first click gives: what needs
attention first (no outcome, stuck, most open work, longest unreviewed). -}
compareBy : Column -> Project -> Project -> Order
compareBy column a b =
    case column of
        Status ->
            compare a.status b.status

        Outcome ->
            compare (hasOutcome a) (hasOutcome b)

        NextActionColumn ->
            compare (nextRank a) (nextRank b)

        Open ->
            compare b.openTasks a.openTasks

        Cadence ->
            compare (Maybe.withDefault 0 a.reviewCadenceDays) (Maybe.withDefault 0 b.reviewCadenceDays)

        LastReview ->
            compare (reviewedMillis a) (reviewedMillis b)


flipOrder : Order -> Order
flipOrder order =
    case order of
        LT ->
            GT

        GT ->
            LT

        EQ ->
            EQ


hasOutcome : Project -> Int
hasOutcome p =
    if p.outcome == Nothing then
        0

    else
        1


nextRank : Project -> Int
nextRank p =
    if p.stuck then
        0

    else if p.nextAction /= Nothing then
        1

    else
        2


reviewedMillis : Project -> Int
reviewedMillis p =
    p.lastReviewedAt
        |> Maybe.andThen (Iso8601.toTime >> Result.toMaybe)
        |> Maybe.map Time.posixToMillis
        |> Maybe.withDefault 0


gridRowView : GridConfig msg -> GridRow -> Html msg
gridRowView config row =
    let
        p =
            row.project
    in
    tr
        [ class "project-row"
        , classList [ ( "is-child", row.depth > 0 ), ( "is-muted", p.status /= "active" ) ]
        , attribute "data-project" p.id
        ]
        (td [ class "c-desc" ] [ nameCell config row ]
            :: List.map (gridCell config p) config.columns
            ++ [ td [ class "c-actions" ] [ div [ class "actions" ] (config.rowActions p) ] ]
        )


nameCell : GridConfig msg -> GridRow -> Html msg
nameCell config row =
    let
        p =
            row.project

        open =
            not (Set.member p.id config.collapsed)
    in
    div [ class "tree-name", style "padding-left" (String.fromInt (row.depth * 24) ++ "px") ]
        [ if row.children > 0 then
            button
                [ type_ "button"
                , class "tree-toggle"
                , attribute "aria-expanded" (boolAttr open)
                , attribute "aria-label"
                    ((if open then
                        "Collapse "

                      else
                        "Expand "
                     )
                        ++ p.id
                    )
                , onClick (config.onToggle p.id)
                ]
                [ Ui.icon
                    (if open then
                        "chevron-down"

                     else
                        "chevron-right"
                    )
                ]

          else
            span [ class "tree-spacer", attribute "aria-hidden" "true" ] []
        , div [ class "min-w-0 flex flex-col" ]
            [ a [ class "desc font-semibold", href (projectHref p.id) ] [ text row.label ]
            , if row.depth > 0 then
                span [ class "tree-path" ] [ text p.id ]

              else
                text ""
            ]
        ]


boolAttr : Bool -> String
boolAttr b =
    if b then
        "true"

    else
        "false"


gridCell : GridConfig msg -> Project -> Column -> Html msg
gridCell config p column =
    case column of
        Status ->
            td [ class "c-status" ]
                [ span [ class ("pill status-pill status-" ++ p.status) ] [ text (statusLabel p.status) ] ]

        Outcome ->
            case p.outcome of
                Just outcome ->
                    td [ class "c-outcome", attribute "title" outcome ] [ text outcome ]

                Nothing ->
                    td [ class "c-outcome text-fg-2 italic" ] [ text "No outcome yet" ]

        NextActionColumn ->
            td [ class "c-next" ] [ gridNextCell p ]

        Open ->
            td [ class "c-num c-open" ] [ openCell p ]

        Cadence ->
            td [ class "c-num text-fg-2" ]
                [ text (Maybe.withDefault "—" (Maybe.map (\d -> String.fromInt d ++ "d") p.reviewCadenceDays)) ]

        LastReview ->
            td [ class "c-num", classList [ ( "text-warn font-semibold", p.reviewDue ), ( "text-fg-2", not p.reviewDue ) ] ]
                [ text (lastReviewLabel config.now p.lastReviewedAt) ]


gridNextCell : Project -> Html msg
gridNextCell p =
    case p.nextAction of
        Just next ->
            span [ class "next-action", attribute "title" next.title ] [ text next.title ]

        Nothing ->
            if p.stuck then
                span [ class "flex items-center gap-2" ]
                    [ span [ class "pill warn" ] [ text "stuck" ]
                    , span [ class "text-caption text-fg-2" ] [ text "no next action" ]
                    ]

            else
                span [ class "text-fg-2" ] [ text "—" ]


openCell : Project -> Html msg
openCell p =
    let
        segment cls n =
            span [ class cls, style "width" (percent n p.openTasks) ] []
    in
    div [ class "open-cell" ]
        [ span [] [ text (String.fromInt p.openTasks) ]
        , span [ class "open-bar", attribute "aria-hidden" "true" ]
            [ segment "open-next" p.buckets.next
            , segment "open-waiting" p.buckets.waiting
            , segment "open-someday" p.buckets.someday
            ]
        ]


percent : Int -> Int -> String
percent n total =
    if total == 0 then
        "0%"

    else
        String.fromFloat (toFloat n * 100 / toFloat total) ++ "%"


lastReviewLabel : Maybe Time.Posix -> Maybe String -> String
lastReviewLabel now reviewed =
    case ( now, reviewed |> Maybe.andThen (Iso8601.toTime >> Result.toMaybe) ) of
        ( _, Nothing ) ->
            "Never"

        ( Just t, Just at ) ->
            case (Time.posixToMillis t - Time.posixToMillis at) // 86400000 of
                0 ->
                    "today"

                days ->
                    String.fromInt days ++ "d ago"

        ( Nothing, Just _ ) ->
            "—"
