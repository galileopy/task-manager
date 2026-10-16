-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module NewProject exposing (main)

{-| The new-project page: name it (optionally inside a parent, which files it as
`parent.name`), say what done looks like, give it a first next action, pick its
status and review cadence, and create it with `POST /api/v1/projects`. A preview
beside the form shows the row it will make on the Projects page.

The name is checked as it is typed against the live and archived projects
(`GET /api/v1/projects`, `GET /api/v1/projects/archived`) and against the
characters a project name may hold; the server checks both again. A first next
action is filed as a `+next` task in the project, so it does not start stuck.

Once created, the form gives way to a confirmation with the ways on: open the
project, create another, or go back to the list.
-}

import Api
import Browser
import Html exposing (Html, a, aside, button, div, form, h2, input, label, nav, option, p, section, select, span, text, textarea)
import Html.Attributes exposing (attribute, class, classList, disabled, for, href, id, placeholder, selected, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Encode as E
import ProjectTable



-- MODEL


type alias Draft =
    { name : String
    , parent : String
    , outcome : String
    , next : String
    , status : String
    , cadence : Int
    }


type alias Created =
    { id : String, hasNext : Bool }


type alias State =
    { live : List String
    , archived : List String
    , draft : Draft
    , created : Maybe Created
    , error : Maybe String
    , busy : Bool
    }


type Model
    = Loading
    | Failed String
    | Loaded State


emptyDraft : Draft
emptyDraft =
    { name = "", parent = "", outcome = "", next = "", status = "active", cadence = 7 }


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, Api.getTasks GotLive (D.list (D.field "id" D.string)) "/api/v1/projects" )



-- UPDATE


type Msg
    = GotLive (Result Http.Error (List String))
    | GotArchived (Result Http.Error (List String))
    | SetName String
    | SetParent String
    | SetOutcome String
    | SetNext String
    | SetStatus String
    | SetCadence Int
    | SetCadenceText String
    | Submit
    | GotCreated (Result Http.Error Created)
    | CreateAnother


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotLive (Ok live), Loading ) ->
            ( Loaded { live = live, archived = [], draft = emptyDraft, created = Nothing, error = Nothing, busy = False }
            , Api.getTasks GotArchived (D.list (D.field "project" D.string)) "/api/v1/projects/archived"
            )

        ( GotLive (Err err), _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( _, Loaded state ) ->
            updateLoaded msg state |> Tuple.mapFirst Loaded

        _ ->
            ( model, Cmd.none )


updateLoaded : Msg -> State -> ( State, Cmd Msg )
updateLoaded msg state =
    let
        edit f =
            ( { state | draft = f state.draft, error = Nothing }, Cmd.none )
    in
    case msg of
        GotArchived (Ok archived) ->
            ( { state | archived = archived }, Cmd.none )

        GotArchived (Err err) ->
            ( { state | error = Just (Api.httpErrorLabel err) }, Cmd.none )

        SetName v ->
            edit (\d -> { d | name = v })

        SetParent v ->
            edit (\d -> { d | parent = v })

        SetOutcome v ->
            edit (\d -> { d | outcome = v })

        SetNext v ->
            edit (\d -> { d | next = v })

        SetStatus v ->
            edit (\d -> { d | status = v })

        SetCadence days ->
            edit (\d -> { d | cadence = days })

        SetCadenceText raw ->
            case String.toInt raw of
                Just days ->
                    if days >= 1 then
                        edit (\d -> { d | cadence = days })

                    else
                        ( state, Cmd.none )

                Nothing ->
                    ( state, Cmd.none )

        Submit ->
            case nameCheck state of
                Filed full ->
                    ( { state | busy = True, error = Nothing }, createProject full state.draft )

                _ ->
                    ( state, Cmd.none )

        GotCreated (Ok created) ->
            ( { state | busy = False, created = Just created, live = created.id :: state.live }, Cmd.none )

        GotCreated (Err err) ->
            ( { state | busy = False, error = Just (createErrorLabel (fullName state.draft) err) }, Cmd.none )

        CreateAnother ->
            ( { state | created = Nothing, draft = emptyDraft }, Cmd.none )

        _ ->
            ( state, Cmd.none )


createErrorLabel : String -> Http.Error -> String
createErrorLabel name err =
    case err of
        Http.BadStatus 409 ->
            name ++ " already exists."

        Http.BadStatus 400 ->
            "The server refused this project. Check its name."

        _ ->
            Api.httpErrorLabel err



-- NAME


fullName : Draft -> String
fullName draft =
    case String.join "-" (String.words draft.name) of
        "" ->
            ""

        slug ->
            if draft.parent == "" then
                slug

            else
                draft.parent ++ "." ++ slug


type NameCheck
    = Unnamed
    | Taken String
    | BadCharacters
    | Filed String


nameCheck : State -> NameCheck
nameCheck state =
    let
        full =
            fullName state.draft

        lower =
            String.toLower full
    in
    if full == "" then
        Unnamed

    else if List.any (\n -> String.toLower n == lower) (state.live ++ state.archived) then
        Taken full

    else if not (validName full) then
        BadCharacters

    else
        Filed full


{-| Mirrors the server's name rule, which checks it again. -}
validName : String -> Bool
validName name =
    String.split "." name
        |> List.all (\segment -> segment /= "" && String.all (\c -> Char.isAlphaNum c || c == '_' || c == '-') segment)



-- HTTP


createProject : String -> Draft -> Cmd Msg
createProject full draft =
    Http.post
        { url = "/api/v1/projects"
        , body =
            Http.jsonBody
                (E.object
                    ([ ( "name", E.string full )
                     , ( "status", E.string draft.status )
                     , ( "reviewCadenceDays", E.int draft.cadence )
                     ]
                        ++ optionalString "outcome" draft.outcome
                        ++ optionalString "nextAction" draft.next
                    )
                )
        , expect = Http.expectJson GotCreated createdDecoder
        }


optionalString : String -> String -> List ( String, E.Value )
optionalString key raw =
    case String.trim raw of
        "" ->
            []

        v ->
            [ ( key, E.string v ) ]


createdDecoder : D.Decoder Created
createdDecoder =
    D.map2 Created
        (D.field "id" D.string)
        (D.field "nextAction" (D.nullable D.value) |> D.map ((/=) Nothing))



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            div [ class "banner warn" ] [ text message ]

        Loaded state ->
            div [ class "stack" ]
                [ nav [ class "breadcrumb", attribute "aria-label" "Breadcrumb" ]
                    [ a [ href "/projects.html" ] [ text "Projects" ]
                    , span [ attribute "aria-hidden" "true" ] [ text "/" ]
                    , span [ attribute "aria-current" "page" ] [ text "New project" ]
                    ]
                , case state.created of
                    Just created ->
                        createdView created

                    Nothing ->
                        formView state
                ]


formView : State -> Html Msg
formView state =
    let
        draft =
            state.draft

        check =
            nameCheck state

        canCreate =
            case check of
                Filed _ ->
                    not state.busy

                _ ->
                    False
    in
    form [ class "new-project", onSubmit Submit, attribute "aria-label" "New project" ]
        [ div [ class "new-project-fields" ]
            [ div [ class "field" ]
                [ label [ for "np-name", class "eyebrow" ] [ text "Project name" ]
                , input
                    [ id "np-name"
                    , class "title-input"
                    , classList [ ( "is-warn", isWarn check ), ( "is-ok", isFiled check ) ]
                    , value draft.name
                    , onInput SetName
                    , placeholder "Name it"
                    , attribute "autocomplete" "off"
                    ]
                    []
                , div [ class "flex flex-wrap items-center gap-3" ]
                    [ label [ class "inline-flex items-center gap-2 text-caption text-fg-2" ]
                        [ text "Inside"
                        , select [ class "input pill-select", onInput SetParent, attribute "aria-label" "Parent project" ]
                            (option [ value "", selected (draft.parent == "") ] [ text "nothing (top level)" ]
                                :: List.map (\p -> option [ value p, selected (draft.parent == p) ] [ text p ]) (List.sort state.live)
                            )
                        ]
                    , nameHint check
                    ]
                ]
            , div [ class "field" ]
                [ label [ for "np-outcome", class "field-title" ] [ text "What does done look like?" ]
                , textarea
                    [ id "np-outcome"
                    , class "input"
                    , value draft.outcome
                    , onInput SetOutcome
                    , placeholder "e.g. The Projects page ships as a table with a column picker and archive in place."
                    ]
                    []
                , span [ class "text-caption text-fg-2" ] [ text "The outcome. Optional, but a project without one is hard to review." ]
                ]
            , div [ class "field" ]
                [ label [ for "np-next", class "field-title" ] [ text "First next action" ]
                , div [ class "next-input" ]
                    [ span [ class "next-box", attribute "aria-hidden" "true" ] []
                    , input [ id "np-next", value draft.next, onInput SetNext, placeholder "The very next physical step" ] []
                    , span [ class "pill next-pill" ] [ text "+next" ]
                    ]
                , span
                    [ class "text-caption"
                    , classList [ ( "text-success", hasText draft.next ), ( "text-fg-2", not (hasText draft.next) ) ]
                    ]
                    [ text
                        (if hasText draft.next then
                            "Created as a +next task in the project."

                         else
                            "Optional. Without one, the project starts out stuck."
                        )
                    ]
                ]
            , div [ class "flex flex-wrap gap-7" ]
                [ div [ class "field" ]
                    [ span [ id "np-status", class "field-title" ] [ text "Status" ]
                    , div [ class "segmented", attribute "role" "group", attribute "aria-labelledby" "np-status" ]
                        (List.map (statusSegment draft.status) [ ( "active", "Active" ), ( "on_hold", "On hold" ) ])
                    ]
                , div [ class "field" ]
                    [ span [ id "np-cadence", class "field-title" ] [ text "Review every" ]
                    , div [ class "flex flex-wrap items-center gap-3" ]
                        [ div [ class "segmented", attribute "role" "group", attribute "aria-labelledby" "np-cadence" ]
                            (List.map (cadenceSegment draft.cadence) [ ( 7, "Week" ), ( 14, "2 weeks" ), ( 30, "Month" ) ])
                        , label [ class "inline-flex items-center gap-2 text-caption text-fg-2" ]
                            [ text "or"
                            , input
                                [ class "input w-20 py-2 px-3"
                                , type_ "number"
                                , Html.Attributes.min "1"
                                , value (String.fromInt draft.cadence)
                                , onInput SetCadenceText
                                , attribute "aria-label" "Custom review cadence in days"
                                ]
                                []
                            , text "days"
                            ]
                        ]
                    ]
                ]
            , case state.error of
                Just message ->
                    div [ class "banner warn" ] [ text message ]

                Nothing ->
                    text ""
            , div [ class "new-project-actions" ]
                [ button [ class "btn", type_ "submit", disabled (not canCreate) ] [ text "Create project" ]
                , a [ class "btn ghost", href "/projects.html" ] [ text "Cancel" ]
                ]
            ]
        , preview state
        ]


statusSegment : String -> ( String, String ) -> Html Msg
statusSegment current ( status, label ) =
    segmentButton (current == status) (SetStatus status) label


cadenceSegment : Int -> ( Int, String ) -> Html Msg
cadenceSegment current ( days, label ) =
    segmentButton (current == days) (SetCadence days) label


segmentButton : Bool -> Msg -> String -> Html Msg
segmentButton on msg label =
    button
        [ type_ "button"
        , class "btn ghost"
        , classList [ ( "is-active", on ) ]
        , attribute "aria-pressed"
            (if on then
                "true"

             else
                "false"
            )
        , onClick msg
        ]
        [ text label ]


nameHint : NameCheck -> Html Msg
nameHint check =
    let
        ( cls, message ) =
            case check of
                Unnamed ->
                    ( "text-fg-2", "Spaces become hyphens." )

                Taken full ->
                    ( "text-warn", full ++ " already exists." )

                BadCharacters ->
                    ( "text-warn", "Only letters, digits, “.”, “-” and “_”." )

                Filed full ->
                    ( "text-success", "Filed as " ++ full )
    in
    span [ class ("name-hint " ++ cls), attribute "aria-live" "polite" ] [ text message ]


isWarn : NameCheck -> Bool
isWarn check =
    case check of
        Taken _ ->
            True

        BadCharacters ->
            True

        _ ->
            False


isFiled : NameCheck -> Bool
isFiled check =
    case check of
        Filed _ ->
            True

        _ ->
            False


hasText : String -> Bool
hasText raw =
    String.trim raw /= ""


preview : State -> Html Msg
preview state =
    let
        draft =
            state.draft

        full =
            fullName draft
    in
    aside [ class "new-project-preview", attribute "aria-label" "Preview" ]
        [ span [ class "eyebrow" ] [ text "How it shows in Projects" ]
        , div [ class "panel" ]
            [ div [ class "preview-head" ]
                [ div [ class "flex items-center justify-between gap-2" ]
                    [ span [ class "preview-name", classList [ ( "text-muted", full == "" ) ] ]
                        [ text
                            (if full == "" then
                                "project-name"

                             else
                                full
                            )
                        ]
                    , span [ class ("pill status-pill status-" ++ draft.status) ] [ text (ProjectTable.statusLabel draft.status) ]
                    ]
                , if hasText draft.outcome then
                    p [ class "m-0 text-ui" ] [ text (String.trim draft.outcome) ]

                  else
                    p [ class "m-0 text-ui text-fg-2 italic" ] [ text "No outcome yet" ]
                ]
            , div [ class "preview-facts" ]
                [ span [ class "text-fg-2" ] [ text "Next action" ]
                , if hasText draft.next then
                    span [] [ text (String.trim draft.next) ]

                  else
                    span [ class "text-warn font-semibold" ] [ text "Stuck — no next action" ]
                , span [ class "text-fg-2" ] [ text "Review" ]
                , span [] [ text ("every " ++ String.fromInt draft.cadence ++ " days") ]
                ]
            ]
        ]


createdView : Created -> Html Msg
createdView created =
    section [ class "panel created-card", attribute "aria-label" "Project created" ]
        [ div [ class "body stack-tight" ]
            [ h2 [ class "m-0" ] [ text ("Created " ++ created.id) ]
            , p [ class "m-0 text-fg-2" ]
                [ text
                    (if created.hasNext then
                        "Its first next action is on your +next list."

                     else
                        "It has no next action yet, so it shows as stuck until you add one."
                    )
                ]
            , div [ class "actions" ]
                [ a [ class "btn", href (ProjectTable.projectHref created.id) ] [ text "Open project" ]
                , button [ class "btn ghost", type_ "button", onClick CreateAnother ] [ text "Create another" ]
                , a [ class "btn ghost", href "/projects.html" ] [ text "Back to projects" ]
                ]
            ]
        ]


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
