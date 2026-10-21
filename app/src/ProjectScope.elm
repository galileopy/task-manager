-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module ProjectScope exposing
    ( ProjectScope, empty, isActive, toggleOnly, toggleHidden, matches, label
    , Msgs, control, closeOn
    )

{-| Which projects a whole page shows, as opposed to a list's own project filter:
one choice that narrows every bucket at once.

Each project is in one of three states: neutral, **only** or **hidden**. With
nothing marked only, every project shows; marking any narrows the page to the
marked ones. Hidden projects are dropped either way. A choice covers the
project's subprojects too (`work` covers `work.api`), the way Taskwarrior's own
`project:work` filter does. Rows without a project are addressed by
`Catalog.noProject`.

The panel's open state is the host page's, not the browser's: a bare
`<details>` only closes from its own summary, and this one should also close on
a click anywhere else or on Escape (`closeOn`).

-}

import Catalog
import Html exposing (Html, button, div, li, span, text, ul)
import Html.Attributes exposing (attribute, class, property, style, type_)
import Html.Events exposing (onClick, preventDefaultOn)
import Json.Decode as D
import Json.Encode as E
import Set exposing (Set)
import Ui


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
    , setOpen : Bool -> msg
    }


{-| A disclosure listing every project on offer, each with an Only and a Hide
toggle, and a Show all that clears both.

`listed` is the page's list before the scope narrows it, so a hidden project
still counts its tasks.

-}
control : Msgs msg -> Bool -> ProjectScope -> Catalog.ProjectOpts -> List Catalog.Task -> Html msg
control msgs open scope opts listed =
    let
        projects =
            opts.names
                ++ (if opts.hasNone then
                        [ Catalog.noProject ]

                    else
                        []
                   )

        counted =
            List.map (\p -> ( p, countListed p listed )) projects

        ( here, others ) =
            List.partition (\( p, n ) -> n > 0 || isMarked scope p) counted
    in
    div [ class "inline-flex items-center gap-2 text-caption text-em" ]
        [ text "projects"
        , Html.node "details"
            [ class (panelClass ++ " relative"), property "open" (E.bool open) ]
            [ Html.node "summary"
                [ class "input w-auto text-ui py-2 px-3 cursor-pointer list-none"
                , preventDefaultOn "click" (D.succeed ( msgs.setOpen (not open), True ))
                ]
                [ text (label scope) ]
            , div
                [ class "absolute left-0 top-full mt-1 z-20 text-fg min-w-64 max-h-96 overflow-auto border border-solid border-rule rounded-2 bg-bg p-2"
                , style "box-shadow" "var(--shadow-lg)"
                ]
                [ hereSection msgs scope here
                , othersSection msgs scope (List.map Tuple.first others)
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


panelClass : String
panelClass =
    "project-scope"


{-| Close the open panel on a mouse-down outside it, or on Escape. Subscribe
only while it is open. -}
closeOn : msg -> Sub msg
closeOn =
    Ui.closeOnOutside panelClass


countListed : String -> List Catalog.Task -> Int
countListed project =
    List.filter (\task -> covers project task.project) >> List.length


isMarked : ProjectScope -> String -> Bool
isMarked scope project =
    Set.member project scope.only || Set.member project scope.hidden


hereSection : Msgs msg -> ProjectScope -> List ( String, Int ) -> Html msg
hereSection msgs scope here =
    ul [ class "flex flex-col gap-1", attribute "data-scope-group" "here" ]
        (if List.isEmpty here then
            [ li [ class "text-caption text-em py-1" ] [ text "No project has tasks in this list." ] ]

         else
            List.map (\( p, n ) -> projectRow msgs scope (Just n) p) here
        )


{-| A native `<details>`: it is inside the panel, so opening it never reaches
`closeOn`. -}
othersSection : Msgs msg -> ProjectScope -> List String -> Html msg
othersSection msgs scope others =
    if List.isEmpty others then
        text ""

    else
        Html.node "details"
            [ class "scope-others mt-2 border-t border-solid border-rule pt-2" ]
            [ Html.node "summary"
                [ class "text-caption text-em cursor-pointer py-1" ]
                [ text (String.fromInt (List.length others) ++ " more with nothing in this list") ]
            , ul [ class "flex flex-col gap-1 mt-1" ] (List.map (projectRow msgs scope Nothing) others)
            ]


projectRow : Msgs msg -> ProjectScope -> Maybe Int -> String -> Html msg
projectRow msgs scope listedCount project =
    li [ class "flex items-center justify-between gap-3", attribute "data-project" project ]
        [ span [ class "text-ui flex items-baseline gap-2 min-w-0" ]
            [ span [ class "truncate" ] [ text (displayName project) ]
            , countBadge listedCount
            ]
        , div [ class "flex gap-1" ]
            [ toggleButton "Only" (Set.member project scope.only) (msgs.toggleOnly project)
            , toggleButton "Hide" (Set.member project scope.hidden) (msgs.toggleHidden project)
            ]
        ]


countBadge : Maybe Int -> Html msg
countBadge listedCount =
    case listedCount of
        Just n ->
            span [ class "text-caption text-fg-2 tabular-nums" ] [ text (String.fromInt n) ]

        Nothing ->
            text ""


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
