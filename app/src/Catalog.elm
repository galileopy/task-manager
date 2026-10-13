-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Catalog exposing
    ( Pill, Task, taskDecoder
    , ProjectOpts, projectOptions, tagOptions, effectiveProject, effectiveTag, noProject, noProjectLabel
    , Filters, applyFilters, filterByQuery, filterLabel
    , sortByDue, sortByProject, sortByUrgency, sortByRank, sortByDoneDesc
    , searchControl, searchControlWith, projectControl, tagControl, sortControl, selectControl
    , CopyStage(..), copyIdButton, keyedRows, flowCrumb, pillsRow, notesView, annotationsView, rawHtml
    )

{-| The catalog table: the row shape `GET /api/v1/dashboard` and
`GET /api/v1/done` both return, plus the filter/sort/search machinery and the
row-cell renderers built on it.

Extracted from `Dashboard.elm` when the Done page needed the same table over a
different row source. Everything here is source-agnostic and msg-agnostic (the
controls and the copy button take their message constructors), so a page only
supplies its own row source, its own sort menu, and whichever row actions apply
to it — the Done page has none, since its rows are closed.

The server pre-renders each row: `pills` are structured `{cls,text}`, while
`metaBits`/`annotations`/`notes` are fragments of **already-escaped** HTML the
page splices in through the `<inner-html>` custom element (see `rawHtml`). Same
trust boundary on both pages: the fragments come from our own server, never from
the task description, which is escaped upstream.
-}

import Html exposing (Html, button, div, input, label, option, select, span, text)
import Html.Attributes as A exposing (class, selected, type_, value)
import Html.Events exposing (onClick, onInput)
import Html.Keyed
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Ui



-- ROWS


type alias Pill =
    { cls : String, text : String }


type alias Task =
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

    -- When the task was closed; null on every pending row.
    , doneISO : Maybe String
    , searchText : String

    -- The coding-work flow stage (null when unset) and the ordered stages it
    -- sits among. The server sends the list on every row, so the breadcrumb
    -- needs no page-level plumbing and Elm keeps no copy of the stages.
    , flowStage : Maybe String
    , flowStages : List String

    -- The manual work order (lower first); null until the task has been moved
    -- or passed by a move. See `sortByRank`.
    , rank : Maybe Float
    }


taskDecoder : D.Decoder Task
taskDecoder =
    D.succeed Task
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
        |> required "doneISO" (D.nullable D.string)
        |> required "searchText" D.string
        |> required "flowStage" (D.nullable D.string)
        |> required "flowStages" (D.list D.string)
        |> required "rank" (D.nullable D.float)


pillDecoder : D.Decoder Pill
pillDecoder =
    D.map2 Pill
        (D.field "cls" D.string)
        (D.field "text" D.string)



-- FILTER OPTIONS


{-| Sentinel for the "(no project)" option — a real project name can't collide
with it, so the filter can single out unscoped rows. -}
noProject : String
noProject =
    "__none__"


noProjectLabel : String
noProjectLabel =
    "(no project)"


{-| The GTD state tags. Kept out of the tag dropdown: they name the bucket a row
sits in, which the page already expresses (a state chip on the dashboard, "all
closed" on the Done page), so offering them as tags would be a second, weaker
copy of that control. -}
stateTags : List String
stateTags =
    [ "in", "next", "waiting", "someday", "reference" ]


type alias ProjectOpts =
    { names : List String, hasNone : Bool }


projectOptions : List Task -> ProjectOpts
projectOptions tasks =
    { names = tasks |> List.filterMap .project |> distinct |> List.sort
    , hasNone = List.any (\t -> t.project == Nothing) tasks
    }


tagOptions : List Task -> List String
tagOptions tasks =
    tasks
        |> List.concatMap .tags
        |> List.filter (\t -> not (List.member t stateTags))
        |> distinct
        |> List.sort


distinct : List String -> List String
distinct =
    List.foldl
        (\x acc ->
            if List.member x acc then
                acc

            else
                x :: acc
        )
        []


{-| The project filter actually in force: a selection that no longer matches any
present value (a stale querystring) falls back to "All" rather than emptying the
list. -}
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



-- FILTER / SORT


{-| The three composable filters, as an extensible record so a page's own view
record satisfies it directly. -}
type alias Filters a =
    { a
        | project : Maybe String
        , tag : Maybe String
        , query : String
    }


{-| Apply the active project + tag filters and the search box (never the page's
own bucket selection or sort) to a row list. -}
applyFilters : Filters a -> ProjectOpts -> List String -> List Task -> List Task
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


{-| A human summary of the filters in force ("in api, tagged flaky, matching
\"enum\""), for a page's empty-state sentence. Empty when nothing narrows. -}
filterLabel : Filters a -> ProjectOpts -> List String -> String
filterLabel v opts tags =
    [ effectiveProject v.project opts
        |> Maybe.map
            (\p ->
                "in "
                    ++ (if p == noProject then
                            noProjectLabel

                        else
                            p
                       )
            )
    , effectiveTag v.tag tags |> Maybe.map (\t -> "tagged " ++ t)
    , if String.trim v.query /= "" then
        Just ("matching \"" ++ String.trim v.query ++ "\"")

      else
        Nothing
    ]
        |> List.filterMap identity
        |> String.join ", "


{-| Free-text search over `searchText` (server-built: description + annotation
text, already lowercased). Whitespace-separated terms are ANDed; a term matches
by case-insensitive substring, or — for a typo — by a length-scaled edit
distance against any single word of the haystack. An empty query is a no-op. -}
filterByQuery : String -> List Task -> List Task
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


sortByUrgency : Task -> Task -> Order
sortByUrgency a b =
    compare b.urgency a.urgency


{-| The manual work order, as the server's `TaskService.move` reads it: ranked
rows first, lowest rank first, then unranked rows by urgency, uuid as the final
tiebreak so the order is total and a move's neighbours are the server's too.
-}
sortByRank : Task -> Task -> Order
sortByRank a b =
    case ( a.rank, b.rank ) of
        ( Just ra, Just rb ) ->
            if ra == rb then
                byUrgencyThenUuid a b

            else
                compare ra rb

        ( Just _, Nothing ) ->
            LT

        ( Nothing, Just _ ) ->
            GT

        ( Nothing, Nothing ) ->
            byUrgencyThenUuid a b


byUrgencyThenUuid : Task -> Task -> Order
byUrgencyThenUuid a b =
    case sortByUrgency a b of
        EQ ->
            compare a.uuid b.uuid

        order ->
            order


sortByDue : Task -> Task -> Order
sortByDue a b =
    if a.dueISO == b.dueISO then
        sortByUrgency a b

    else
        compareMaybeLast a.dueISO b.dueISO


sortByProject : Task -> Task -> Order
sortByProject a b =
    if a.project == b.project then
        sortByUrgency a b

    else
        compareMaybeLast a.project b.project


{-| Most recently closed first. A row with no close date (never happens on the
Done page, possible on a pending row) sorts last. -}
sortByDoneDesc : Task -> Task -> Order
sortByDoneDesc a b =
    case ( a.doneISO, b.doneISO ) of
        ( Just da, Just db ) ->
            compare db da

        _ ->
            compareMaybeLast a.doneISO b.doneISO


{-| Ascending compare that always sorts `Nothing` to the end. -}
compareMaybeLast : Maybe comparable -> Maybe comparable -> Order
compareMaybeLast a b =
    case ( a, b ) of
        ( Nothing, Nothing ) ->
            EQ

        ( Nothing, _ ) ->
            GT

        ( _, Nothing ) ->
            LT

        ( Just x, Just y ) ->
            compare x y



-- CONTROLS


controlLabel : String -> List (Html msg) -> Html msg
controlLabel name body =
    label [ class "inline-flex items-center gap-2 min-w-0 max-w-full text-caption text-em" ] (text name :: body)


searchControl : (String -> msg) -> String -> Html msg
searchControl =
    searchControlWith "desc or notes…"


{-| The same search box under a caller-supplied placeholder — the project table
searches names and outcomes, not descriptions and notes, and the box should say
so. -}
searchControlWith : String -> (String -> msg) -> String -> Html msg
searchControlWith placeholder toMsg query =
    controlLabel "search"
        [ div [ class "relative" ]
            [ input
                [ class "input w-56 text-ui py-2 pl-3 pr-8"
                , type_ "text"
                , A.placeholder placeholder
                , A.autocomplete False
                , value query
                , onInput toMsg
                ]
                []
            , if query /= "" then
                button
                    [ class "absolute inset-y-0 right-2 flex items-center text-fg-2 hover:text-fg"
                    , type_ "button"
                    , A.attribute "aria-label" "clear search"
                    , onClick (toMsg "")
                    ]
                    [ text "×" ]

              else
                text ""
            ]
        ]


projectControl : (String -> msg) -> Maybe String -> ProjectOpts -> Html msg
projectControl toMsg current opts =
    let
        allOption =
            option [ value "", selected (current == Nothing) ] [ text "All projects" ]

        nameOptions =
            List.map (\name -> option [ value name, selected (current == Just name) ] [ text name ]) opts.names

        noneOption =
            if opts.hasNone then
                [ option [ value noProject, selected (current == Just noProject) ] [ text noProjectLabel ] ]

            else
                []
    in
    controlLabel "project"
        [ selectInput toMsg (allOption :: nameOptions ++ noneOption) ]


tagControl : (String -> msg) -> Maybe String -> List String -> Html msg
tagControl toMsg current tags =
    controlLabel "tag"
        [ selectInput toMsg
            (option [ value "", selected (current == Nothing) ] [ text "All tags" ]
                :: List.map (\t -> option [ value t, selected (current == Just t) ] [ text t ]) tags
            )
        ]


{-| The sort menu. Options are `(value, label)` pairs so each page names its own
sort keys (the Done page leads with "Completed", which the dashboard has no use
for). -}
sortControl : (String -> msg) -> List ( String, String ) -> String -> Html msg
sortControl =
    selectControl "sort"


{-| A labelled dropdown over `(value, label)` pairs — the shape `sortControl` and
the project table's status filter share, so the two toolbars read identically. -}
selectControl : String -> (String -> msg) -> List ( String, String ) -> String -> Html msg
selectControl name toMsg options current =
    controlLabel name
        [ selectInput toMsg
            (List.map (\( v, l ) -> option [ value v, selected (v == current) ] [ text l ]) options)
        ]


selectInput : (String -> msg) -> List (Html msg) -> Html msg
selectInput toMsg options =
    select [ class "input w-auto min-w-0 max-w-full truncate text-ui py-2 pl-3 pr-10", onInput toMsg ] options



-- ROW CELLS


{-| The copy-id feedback stage for the single row whose button is active.
`Copying` shows a spinner (fired on click); `Copied` shows the green "copied"
label and is only reached when the clipboard write actually resolves. -}
type CopyStage
    = Copying
    | Copied


{-| The copy-id button. Resting state shows the short uuid; a click enters the
`Copying` spinner stage, and a resolved clipboard write flips it to the green
"copied" label before the timed reset returns it to rest. -}
copyIdButton : (String -> msg) -> Maybe CopyStage -> Task -> Html msg
copyIdButton toMsg copyStage t =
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
        , onClick (toMsg t.uuid)
        ]
        body


{-| A keyed `<tbody>`: each row is tagged with its task uuid so Elm's virtual
DOM patches only the rows that actually changed after a reload, instead of
rebuilding the whole table subtree. Without this a single row action re-creates
every row's DOM (the visible "flicker" / relayout on every interaction). -}
keyedRows : (Task -> Html msg) -> List Task -> Html msg
keyedRows render tasks =
    Html.Keyed.node "tbody" [] (List.map (\t -> ( t.uuid, render t )) tasks)


{-| The flow breadcrumb: every stage in order, the row's own highlighted, the
ones before it marked passed. Nothing at all for a row with no stage, so an
ordinary task's row is unchanged. -}
flowCrumb : Task -> Html msg
flowCrumb t =
    case t.flowStage of
        Nothing ->
            text ""

        Just current ->
            let
                -- Stages before the current one; an unknown stage (never
                -- sent, but not unrepresentable) marks nothing passed.
                passed =
                    if List.member current t.flowStages then
                        takeWhile ((/=) current) t.flowStages

                    else
                        []

                step stage =
                    Html.li
                        (class
                            ("flow-crumb-step"
                                ++ (if stage == current then
                                        " is-current"

                                    else if List.member stage passed then
                                        " is-passed"

                                    else
                                        ""
                                   )
                            )
                            :: (if stage == current then
                                    [ A.attribute "aria-current" "step" ]

                                else
                                    []
                               )
                        )
                        [ text stage ]
            in
            Html.ol [ class "flow-crumb", A.attribute "aria-label" "flow stage" ]
                (List.map step t.flowStages)


takeWhile : (a -> Bool) -> List a -> List a
takeWhile keep list =
    case list of
        x :: rest ->
            if keep x then
                x :: takeWhile keep rest

            else
                []

        [] ->
            []


{-| Pills get their own row under the title (not inline with it). -}
pillsRow : List Pill -> Html msg
pillsRow pills =
    if List.isEmpty pills then
        text ""

    else
        div [ class "mt-1" ]
            [ span [ class "tags" ] (List.map pillView pills) ]


pillView : Pill -> Html msg
pillView p =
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


notesView : Maybe String -> Html msg
notesView notes =
    case notes of
        Just n ->
            if String.isEmpty (String.trim n) then
                text ""

            else
                div [ class "body-note" ] [ rawHtml n ]

        Nothing ->
            text ""


annotationsView : List String -> Html msg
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
(defined in the host page), which assigns its own `innerHTML` from the plain
`content` attribute. Same trust boundary the JS version had: the fragment comes
from our own server, never from the (escaped-upstream) task description. -}
rawHtml : String -> Html msg
rawHtml html =
    Html.node "inner-html" [ A.attribute "content" html ] []
