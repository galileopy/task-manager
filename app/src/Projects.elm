module Projects exposing (main)

{-| Elm spike: port of app/views/projects.js.

The project list with a new-project form. Each card shows name/status/
outcome, a "stuck" pill when the project is active with no next action, a
next-action callout when one exists, and a link to `/project.html?project=…`
(kept as a plain JS page link — E3d ports that page separately as
ProjectDetail.elm).

Form-centric list page — no TaskList involvement (this list has no
row-level task actions, just a detail link).
-}

import Api
import Browser
import Html exposing (Html, a, article, button, div, form, h1, header, input, section, span, text, textarea)
import Html.Attributes exposing (class, disabled, hidden, href, id, type_, value)
import Html.Events exposing (onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Json.Encode as E
import Ui



-- MODEL


type alias NextAction =
    { title : String }


type alias Project =
    { id : String
    , name : String
    , status : String
    , outcome : Maybe String
    , stuck : Bool
    , nextAction : Maybe NextAction
    }


type alias NewProject =
    { name : String, outcome : String }


type alias State =
    { projects : List Project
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
    = GotProjects (Result Http.Error (List Project))
    | Reloaded (Result Http.Error (List Project))
    | SetName String
    | SetOutcome String
    | Submit
    | Created (Result Http.Error ())


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotProjects (Ok projects), _ ) ->
            ( Loaded { projects = projects, newProject = { name = "", outcome = "" }, banner = Nothing, busy = False }, Cmd.none )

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

        _ ->
            ( model, Cmd.none )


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


projectDecoder : D.Decoder Project
projectDecoder =
    D.succeed Project
        |> required "id" D.string
        |> required "name" D.string
        |> required "status" D.string
        |> required "outcome" (D.nullable D.string)
        |> required "stuck" D.bool
        |> required "nextAction" (D.nullable (D.map NextAction (D.field "title" D.string)))


fetchProjects : Cmd Msg
fetchProjects =
    Api.getTasks GotProjects (D.list projectDecoder) projectsUrl


fetchProjectsReload : Cmd Msg
fetchProjectsReload =
    Api.getTasks Reloaded (D.list projectDecoder) projectsUrl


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
                , section [ class "list" ] (List.map viewProjectCard state.projects)
                , Ui.emptyState (List.isEmpty state.projects) "No projects yet."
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


viewProjectCard : Project -> Html Msg
viewProjectCard project =
    article [ class "comment" ]
        [ header []
            [ span [ class "who" ] [ text project.name ]
            , div [ class "inline-actions" ]
                ([ span [ class "pill" ] [ text project.status ] ]
                    ++ (if project.stuck then
                            [ span [ class "pill warn" ] [ text "stuck" ] ]

                        else
                            []
                       )
                )
            ]
        , div [ class "body stack-tight" ]
            ([ span [ class "text-fg-2" ] [ text (Maybe.withDefault "No outcome yet." project.outcome) ] ]
                ++ (case project.nextAction of
                        Just next ->
                            [ div [ class "banner" ] [ text ("Next action: " ++ next.title) ] ]

                        Nothing ->
                            []
                   )
                ++ [ div [ class "actions" ]
                        [ a [ class "btn ghost", href ("/project.html?project=" ++ project.id) ] [ text "Open project" ] ]
                   ]
            )
        ]


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
