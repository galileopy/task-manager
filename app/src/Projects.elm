-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Projects exposing (main)

{-| The project list: a "New project" form over the shared `ProjectTable`.

The table (row shape, filters, sorters, row cells) is `ProjectTable.elm`, shared
with the Weekly review's two project panels. This page's row action is a link to
`/project.html?project=…`; the review's is "Mark reviewed". Rows come from
`GET /api/v1/projects` as they always did — the table decodes the whole payload
(the cadence/last-reviewed fields included), so no server change was needed here.
-}

import Api
import Browser
import Html exposing (Html, button, div, form, header, input, section, span, text, textarea)
import Html.Attributes exposing (class, disabled, id, type_, value)
import Html.Events exposing (onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Encode as E
import ProjectTable
import Ui



-- MODEL


type alias NewProject =
    { name : String, outcome : String }


type alias State =
    { projects : List ProjectTable.Project
    , filters : ProjectTable.Filters
    , newProject : NewProject
    , banner : Maybe Ui.Banner
    , busy : Bool
    }


type Model
    = Loading
    | Failed String
    | Loaded State


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, fetchProjects )



-- UPDATE


type Msg
    = GotProjects (Result Http.Error (List ProjectTable.Project))
    | Reloaded (Result Http.Error (List ProjectTable.Project))
    | SetName String
    | SetOutcome String
    | Submit
    | Created (Result Http.Error ())
    | SetQuery String
    | SetStatus String
    | SetSort String
    | ResetFilters


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotProjects (Ok projects), _ ) ->
            ( Loaded
                { projects = projects
                , filters = ProjectTable.defaultFilters
                , newProject = { name = "", outcome = "" }
                , banner = Nothing
                , busy = False
                }
            , Cmd.none
            )

        ( GotProjects (Err err), _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( Reloaded (Ok projects), Loaded state ) ->
            ( Loaded { state | projects = projects, busy = False }, Cmd.none )

        ( Reloaded (Err err), Loaded state ) ->
            ( Loaded { state | busy = False, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        ( SetName v, Loaded state ) ->
            ( Loaded { state | newProject = setName v state.newProject }, Cmd.none )

        ( SetOutcome v, Loaded state ) ->
            ( Loaded { state | newProject = setOutcome v state.newProject }, Cmd.none )

        ( Submit, Loaded state ) ->
            case String.trim state.newProject.name of
                "" ->
                    ( Loaded { state | banner = Just (Ui.warn "Enter a project name.") }, Cmd.none )

                name ->
                    ( Loaded { state | busy = True }, createProject name (String.trim state.newProject.outcome) )

        ( Created (Ok ()), Loaded state ) ->
            ( Loaded { state | banner = Nothing }, fetchProjectsReload )

        ( Created (Err err), Loaded state ) ->
            ( Loaded { state | busy = False, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        ( SetQuery raw, Loaded state ) ->
            ( Loaded (mapFilters (\f -> { f | query = raw }) state), Cmd.none )

        ( SetStatus raw, Loaded state ) ->
            ( Loaded (mapFilters (\f -> { f | status = nonEmpty raw }) state), Cmd.none )

        ( SetSort raw, Loaded state ) ->
            ( Loaded (mapFilters (\f -> { f | sort = raw }) state), Cmd.none )

        ( ResetFilters, Loaded state ) ->
            ( Loaded (mapFilters (\_ -> ProjectTable.defaultFilters) state), Cmd.none )

        _ ->
            ( model, Cmd.none )


mapFilters : (ProjectTable.Filters -> ProjectTable.Filters) -> State -> State
mapFilters f state =
    { state | filters = f state.filters }


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw


setName : String -> NewProject -> NewProject
setName v np =
    { np | name = v }


setOutcome : String -> NewProject -> NewProject
setOutcome v np =
    { np | outcome = v }



-- HTTP


projectsUrl : String
projectsUrl =
    "/api/v1/projects"


fetchProjects : Cmd Msg
fetchProjects =
    Api.getTasks GotProjects (D.list ProjectTable.projectDecoder) projectsUrl


fetchProjectsReload : Cmd Msg
fetchProjectsReload =
    Api.getTasks Reloaded (D.list ProjectTable.projectDecoder) projectsUrl


createProject : String -> String -> Cmd Msg
createProject name outcome =
    Http.post
        { url = projectsUrl
        , body =
            Http.jsonBody
                (E.object
                    ([ ( "name", E.string name ) ]
                        ++ (if outcome == "" then
                                []

                            else
                                [ ( "outcome", E.string outcome ) ]
                           )
                    )
                )
        , expect = Http.expectWhatever Created
        }



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ viewNewProjectPanel state
                , case state.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        text ""
                , viewProjectTable state
                ]


viewNewProjectPanel : State -> Html Msg
viewNewProjectPanel state =
    section [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text "New project" ] ]
        , div [ class "body" ]
            [ form [ class "form-grid", onSubmit Submit ]
                [ div [ class "field" ]
                    [ Html.label [ Html.Attributes.for "name" ] [ text "Name" ]
                    , input [ class "input", id "name", type_ "text", value state.newProject.name, onInput SetName ] []
                    ]
                , div [ class "field" ]
                    [ Html.label [ Html.Attributes.for "outcome" ] [ text "Outcome" ]
                    , textarea [ class "input", id "outcome", value state.newProject.outcome, onInput SetOutcome ] []
                    ]
                , div [ class "actions" ]
                    [ button [ class "btn", type_ "submit", disabled state.busy ] [ text "Create project" ] ]
                ]
            ]
        ]


viewProjectTable : State -> Html Msg
viewProjectTable state =
    let
        rows =
            ProjectTable.selectRows state.filters state.projects
    in
    section [ class "stack" ]
        [ div [ class "flex flex-wrap items-end justify-end gap-4 mb-5 border-b border-rule" ]
            [ ProjectTable.filterControls filterMsgs state.filters state.projects ]
        , if List.isEmpty rows then
            Ui.emptyState True (emptyLabel state)

          else
            ProjectTable.tableView tableConfig rows
        ]


{-| The empty sentence names which of the two emptinesses this is: no projects at
all, or none left after the toolbar narrowed the list. -}
emptyLabel : State -> String
emptyLabel state =
    if List.isEmpty state.projects then
        "No projects yet."

    else
        "No projects match the current filters."


filterMsgs : ProjectTable.FilterMsgs Msg
filterMsgs =
    { setQuery = SetQuery
    , setStatus = SetStatus
    , setSort = SetSort
    , reset = ResetFilters
    }


{-| This page's row action: open the project's own page. -}
tableConfig : ProjectTable.Config Msg
tableConfig =
    { rowActions =
        \p -> [ ProjectTable.linkAction "Open project" ("/project.html?project=" ++ p.id) ]
    }


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
