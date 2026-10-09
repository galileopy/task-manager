-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module ProjectScope exposing
    ( ProjectScope, empty, isActive, toggleOnly, toggleHidden, matches, label
    , Msgs, control
    )

{-| Which projects a whole page shows, as opposed to a list's own project filter:
one choice that narrows every bucket at once.

Each project is in one of three states: neutral, **only** or **hidden**. With
nothing marked only, every project shows; marking any narrows the page to the
marked ones. Hidden projects are dropped either way. A choice covers the
project's subprojects too (`work` covers `work.api`), the way Taskwarrior's own
`project:work` filter does. Rows without a project are addressed by
`Catalog.noProject`.

-}

import Catalog
import Html exposing (Html, button, div, li, span, text, ul)
import Html.Attributes exposing (attribute, class, style, type_)
import Html.Events exposing (onClick)
import Set exposing (Set)


type alias ProjectScope =
    { only : Set String, hidden : Set String }


empty : ProjectScope
empty =
    { only = Set.empty, hidden = Set.empty }


isActive : ProjectScope -> Bool
isActive scope =
    not (Set.isEmpty scope.only && Set.isEmpty scope.hidden)


{-| Mark a project only, or take the mark back off. A project is never both
only and hidden, so marking one clears the other. -}
toggleOnly : String -> ProjectScope -> ProjectScope
toggleOnly project scope =
    { only = toggle project scope.only, hidden = Set.remove project scope.hidden }


toggleHidden : String -> ProjectScope -> ProjectScope
toggleHidden project scope =
    { only = Set.remove project scope.only, hidden = toggle project scope.hidden }


toggle : comparable -> Set comparable -> Set comparable
toggle x set =
    if Set.member x set then
        Set.remove x set

    else
        Set.insert x set


matches : ProjectScope -> Catalog.Task -> Bool
matches scope task =
    let
        covered =
            Set.foldl (\choice found -> found || covers choice task.project) False
    in
    (Set.isEmpty scope.only || covered scope.only) && not (covered scope.hidden)


covers : String -> Maybe String -> Bool
covers choice project =
    case project of
        Nothing ->
            choice == Catalog.noProject

        Just p ->
            p == choice || String.startsWith (choice ++ ".") p


{-| "only api, ops · hiding home", or "All projects" when nothing is marked. -}
label : ProjectScope -> String
label scope =
    let
        part prefix set =
            if Set.isEmpty set then
                []

            else
                [ prefix ++ String.join ", " (List.map displayName (Set.toList set)) ]
    in
    case part "only " scope.only ++ part "hiding " scope.hidden of
        [] ->
            "All projects"

        parts ->
            String.join " · " parts


displayName : String -> String
displayName project =
    if project == Catalog.noProject then
        Catalog.noProjectLabel

    else
        project



-- VIEW


type alias Msgs msg =
    { toggleOnly : String -> msg
    , toggleHidden : String -> msg
    , clear : msg
    }


{-| A disclosure listing every project on offer, each with an Only and a Hide
toggle, and a Show all that clears both. -}
control : Msgs msg -> ProjectScope -> Catalog.ProjectOpts -> Html msg
control msgs scope opts =
    let
        projects =
            opts.names
                ++ (if opts.hasNone then
                        [ Catalog.noProject ]

                    else
                        []
                   )
    in
    div [ class "inline-flex items-center gap-2 text-caption text-em" ]
        [ text "projects"
        , Html.node "details"
            [ class "project-scope relative" ]
            [ Html.node "summary"
                [ class "input w-auto text-ui py-2 px-3 cursor-pointer list-none" ]
                [ text (label scope) ]
            , div
                [ class "absolute left-0 top-full mt-1 z-20 min-w-64 max-h-96 overflow-auto border border-solid border-rule rounded-2 bg-bg p-2"
                , style "box-shadow" "var(--shadow-lg)"
                ]
                [ ul [ class "flex flex-col gap-1" ] (List.map (projectRow msgs scope) projects)
                , button
                    [ type_ "button"
                    , class "input w-full text-ui py-1 px-3 mt-2 disabled:opacity-40"
                    , onClick msgs.clear
                    , Html.Attributes.disabled (not (isActive scope))
                    ]
                    [ text "Show all" ]
                ]
            ]
        ]


projectRow : Msgs msg -> ProjectScope -> String -> Html msg
projectRow msgs scope project =
    li [ class "flex items-center justify-between gap-3", attribute "data-project" project ]
        [ span [ class "text-ui" ] [ text (displayName project) ]
        , div [ class "flex gap-1" ]
            [ toggleButton "Only" (Set.member project scope.only) (msgs.toggleOnly project)
            , toggleButton "Hide" (Set.member project scope.hidden) (msgs.toggleHidden project)
            ]
        ]


toggleButton : String -> Bool -> msg -> Html msg
toggleButton name pressed msg =
    button
        [ type_ "button"
        , class
            ("tab-btn text-caption py-0.5 px-2"
                ++ (if pressed then
                        " active"

                    else
                        ""
                   )
            )
        , attribute "aria-pressed"
            (if pressed then
                "true"

             else
                "false"
            )
        , onClick msg
        ]
        [ text name ]
