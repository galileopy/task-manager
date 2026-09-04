-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module ProjectTable exposing
    ( Project, NextAction, projectDecoder
    , Config, Action, linkAction, buttonAction
    , tableView
    , Filters, defaultFilters, filtersActive, FilterMsgs, filterControls, selectRows, statusOptions
    )

{-| The project table: the row shape `GET /api/v1/projects` returns, its
filter/sort toolbar, and the row renderer — shared by the Projects page and the
Weekly review's two project panels.

A **sibling** of `CatalogTable`, not a reuse of it: a project is not a
`Catalog.Task` (no uuid, no due date, no GTD bucket), so the row shape, the
filters and the sorters are all its own. What it does share is the visual
language — `table.task-table`, the same cells, the same pills — and the toolbar
idiom, so the two tables read the same on a page that shows both.

Unlike `CatalogTable` this module holds **no state**: it owns no row menu, no
inline form and no write. Every row action is the host's, supplied through
`Config.rowActions` (the Projects page's "Open project" link, the review's
"Mark reviewed" button), which is why the whole module is msg-generic like
`Catalog` rather than an embedded component with its own `Msg`.

-}

import Catalog
import Html exposing (Html, a, button, div, span, table, td, text)
import Html.Attributes exposing (class, href, type_)
import Html.Events exposing (onClick)
import Html.Keyed
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)



-- ROWS


type alias NextAction =
    { id : String, title : String }


type alias Project =
    { id : String
    , name : String
    , status : String
    , outcome : Maybe String
    , stuck : Bool
    , nextAction : Maybe NextAction
    , reviewCadenceDays : Maybe Int
    , lastReviewedAt : Maybe String
    }


projectDecoder : D.Decoder Project
projectDecoder =
    D.succeed Project
        |> required "id" D.string
        |> required "name" D.string
        |> required "status" D.string
        |> required "outcome" (D.nullable D.string)
        |> required "stuck" D.bool
        |> required "nextAction" (D.nullable nextActionDecoder)
        |> required "reviewCadenceDays" (D.nullable D.int)
        |> required "lastReviewedAt" (D.nullable D.string)


nextActionDecoder : D.Decoder NextAction
nextActionDecoder =
    D.map2 NextAction
        (D.field "id" D.string)
        (D.field "title" D.string)



-- FILTERS


{-| One list's filter state, mirroring `CatalogTable.Filters`: a free-text query,
one optional narrowing dropdown, and a sort key.
-}
type alias Filters =
    { query : String
    , status : Maybe String
    , sort : String
    }


defaultFilters : Filters
defaultFilters =
    { query = "", status = Nothing, sort = defaultSort }


{-| Whether anything is narrowing the list — gates the Reset button. -}
filtersActive : Filters -> Bool
filtersActive f =
    f /= defaultFilters


sorts : List String
sorts =
    [ "name", "status", "stuck" ]


defaultSort : String
defaultSort =
    "name"


sortLabel : String -> String
sortLabel s =
    case s of
        "name" ->
            "Name"

        "status" ->
            "Status"

        "stuck" ->
            "Stuck first"

        _ ->
            s


sortOptions : List ( String, String )
sortOptions =
    List.map (\s -> ( s, sortLabel s )) sorts


sorterFor : String -> (Project -> Project -> Order)
sorterFor sort =
    case sort of
        "status" ->
            \a b ->
                if a.status == b.status then
                    byName a b

                else
                    compare a.status b.status

        "stuck" ->
            \a b ->
                if a.stuck == b.stuck then
                    byName a b

                else if a.stuck then
                    LT

                else
                    GT

        _ ->
            byName


byName : Project -> Project -> Order
byName a b =
    compare (String.toLower a.name) (String.toLower b.name)


{-| Every status present in the list, so the dropdown offers exactly what can be
selected (a project's status is sidecar-defined, not a fixed vocabulary here). -}
statusOptions : List Project -> List String
statusOptions projects =
    projects
        |> List.map .status
        |> List.foldl
            (\s acc ->
                if List.member s acc then
                    acc

                else
                    s :: acc
            )
            []
        |> List.sort


{-| The rows a list actually shows: status + search applied, then sorted. A
status selection that matches nothing present (a stale filter) falls back to
"All", the same way `Catalog.effectiveProject` does. -}
selectRows : Filters -> List Project -> List Project
selectRows f projects =
    projects
        |> byStatus (effectiveStatus f.status projects)
        |> byQuery f.query
        |> List.sortWith (sorterFor f.sort)


effectiveStatus : Maybe String -> List Project -> Maybe String
effectiveStatus current projects =
    case current of
        Just s ->
            if List.member s (statusOptions projects) then
                Just s

            else
                Nothing

        Nothing ->
            Nothing


byStatus : Maybe String -> List Project -> List Project
byStatus current projects =
    case current of
        Just s ->
            List.filter (\p -> p.status == s) projects

        Nothing ->
            projects


{-| Search over name + outcome: whitespace-separated terms are ANDed, each
matched as a case-insensitive substring. -}
byQuery : String -> List Project -> List Project
byQuery raw projects =
    if String.trim raw == "" then
        projects

    else
        let
            terms =
                String.words (String.toLower raw)
        in
        List.filter (\p -> List.all (\t -> String.contains t (haystack p)) terms) projects


haystack : Project -> String
haystack p =
    String.toLower (p.name ++ " " ++ Maybe.withDefault "" p.outcome)


{-| The host's message constructors for the toolbar's four controls — the same
shape `CatalogTable.FilterMsgs` has, minus the filters a project has no notion
of. -}
type alias FilterMsgs msg =
    { setQuery : String -> msg
    , setStatus : String -> msg
    , setSort : String -> msg
    , reset : msg
    }


{-| The search / status / sort / reset row, assembled once so no page
re-composes it. -}
filterControls : FilterMsgs msg -> Filters -> List Project -> Html msg
filterControls msgs f projects =
    div [ class "flex flex-wrap items-center gap-4 pb-2" ]
        [ Catalog.searchControlWith "name or outcome…" msgs.setQuery f.query
        , Catalog.selectControl "status"
            msgs.setStatus
            (( "", "All statuses" ) :: List.map (\s -> ( s, s )) (statusOptions projects))
            (Maybe.withDefault "" (effectiveStatus f.status projects))
        , Catalog.sortControl msgs.setSort sortOptions f.sort
        , button
            [ type_ "button"
            , class "input w-auto text-ui py-2 px-3 disabled:opacity-40"
            , onClick msgs.reset
            , Html.Attributes.disabled (not (filtersActive f))
            ]
            [ text "Reset" ]
        ]



-- VIEW


{-| A row action the table doesn't own. The Projects page's is a link to the
project page; the review's is a button that PATCHes `markReviewedNow`. Both are
built by the host, which is also what runs them.
-}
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
    Html.tr [ class "project-row" ]
        [ td [ class "c-desc" ]
            [ div [ class "desc-line" ] [ span [ class "desc font-semibold" ] [ text p.name ] ]
            , div [ class "mt-1" ] [ span [ class "tags" ] (pills p) ]
            ]
        , td [ class "c-outcome text-fg-2" ]
            [ text (Maybe.withDefault "No outcome yet." p.outcome) ]
        , td [ class "c-next" ] [ nextActionCell p ]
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


nextActionCell : Project -> Html msg
nextActionCell p =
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
