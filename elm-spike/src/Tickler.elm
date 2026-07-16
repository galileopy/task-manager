module Tickler exposing (main)

{-| Elm spike: port of app/views/tickler.js.

Mirrors the static page's markup exactly (same classes — the built
Tailwind app.css styles it). Row actions = the ROW_ACTIONS.tickler preset:
Activate now (PATCH deferUntil:null), Done (POST /complete), Drop (POST /drop).
base.js still runs on the host page for nav/theme/palette; Elm owns only
the task list region.
-}

import Browser
import Html exposing (Html, article, button, div, header, section, span, text)
import Html.Attributes exposing (class, disabled, hidden)
import Html.Events exposing (onClick)
import Http
import Json.Decode as D
import Json.Encode as E



-- MODEL


type alias Task =
    { id : String
    , title : String
    , context : Maybe String
    , energy : Maybe String
    , timeEstimateMinutes : Maybe Int
    , waitingOn : Maybe String
    , deferUntil : Maybe String
    }


type Model
    = Loading
    | Loaded { tasks : List Task, busyId : Maybe String, error : Maybe String }
    | Failed String


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, fetchTasks )



-- UPDATE


type Action
    = Activate
    | Done
    | Drop


type Msg
    = GotTasks (Result Http.Error (List Task))
    | Run Action Task
    | ActionFinished (Result Http.Error ())


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case msg of
        GotTasks (Ok tasks) ->
            ( Loaded { tasks = tasks, busyId = Nothing, error = Nothing }, Cmd.none )

        GotTasks (Err err) ->
            ( Failed (httpErrorLabel err), Cmd.none )

        Run action task ->
            ( markBusy task.id model, runAction action task )

        ActionFinished (Ok ()) ->
            ( model, fetchTasks )

        ActionFinished (Err err) ->
            ( markError (httpErrorLabel err) model, Cmd.none )


markBusy : String -> Model -> Model
markBusy id model =
    case model of
        Loaded state ->
            Loaded { state | busyId = Just id, error = Nothing }

        _ ->
            model


markError : String -> Model -> Model
markError message model =
    case model of
        Loaded state ->
            Loaded { state | busyId = Nothing, error = Just message }

        _ ->
            model


httpErrorLabel : Http.Error -> String
httpErrorLabel err =
    case err of
        Http.BadStatus code ->
            "Request failed (" ++ String.fromInt code ++ ")"

        Http.BadBody detail ->
            "Unexpected response: " ++ detail

        Http.Timeout ->
            "Request timed out"

        Http.NetworkError ->
            "Network error"

        Http.BadUrl url ->
            "Bad URL: " ++ url



-- API


taskDecoder : D.Decoder Task
taskDecoder =
    D.map7 Task
        (D.field "id" D.string)
        (D.field "title" D.string)
        (D.field "context" (D.nullable D.string))
        (D.field "energy" (D.nullable D.string))
        (D.field "timeEstimateMinutes" (D.nullable D.int))
        (D.field "waitingOn" (D.nullable D.string))
        (D.field "deferUntil" (D.nullable D.string))


fetchTasks : Cmd Msg
fetchTasks =
    Http.get
        { url = "/api/v1/tasks/tickler"
        , expect = Http.expectJson GotTasks (D.list taskDecoder)
        }


runAction : Action -> Task -> Cmd Msg
runAction action task =
    let
        path suffix =
            "/api/v1/tasks/" ++ task.id ++ suffix

        expect =
            Http.expectWhatever ActionFinished
    in
    case action of
        Done ->
            Http.post { url = path "/complete", body = Http.jsonBody (E.object []), expect = expect }

        Drop ->
            Http.post { url = path "/drop", body = Http.jsonBody (E.object []), expect = expect }

        Activate ->
            Http.request
                { method = "PATCH"
                , headers = []
                , url = path ""
                , body = Http.jsonBody (E.object [ ( "deferUntil", E.null ) ])
                , expect = expect
                , timeout = Nothing
                , tracker = Nothing
                }



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading ->
            emptyState False

        Failed message ->
            div [ class "banner warn" ] [ text message ]

        Loaded { tasks, busyId, error } ->
            div [ class "stack" ]
                [ case error of
                    Just message ->
                        div [ class "banner warn" ] [ text message ]

                    Nothing ->
                        text ""
                , section [ class "list" ] (List.map (viewTask busyId) tasks)
                , emptyState (not (List.isEmpty tasks))
                ]


emptyState : Bool -> Html Msg
emptyState hide =
    div
        [ class "p-6 border border-dashed border-rule rounded-2 text-fg-2 bg-bg-soft"
        , hidden hide
        ]
        [ text "No tasks are deferred right now." ]


viewTask : Maybe String -> Task -> Html Msg
viewTask busyId task =
    let
        busy =
            busyId == Just task.id
    in
    article [ class "comment" ]
        [ header []
            [ span [ class "who" ] [ text task.title ]
            , span [ class "text-fg-2" ] [ text (deferLabel task.deferUntil) ]
            ]
        , div [ class "body stack-tight" ]
            [ div [ class "task-meta" ] (List.map metaTag (metaFragments task))
            , div [ class "row-actions inline-actions" ]
                [ actionButton busy "Activate now" False (Run Activate task)
                , actionButton busy "Done" False (Run Done task)
                , actionButton busy "Drop" True (Run Drop task)
                ]
            ]
        ]


actionButton : Bool -> String -> Bool -> Msg -> Html Msg
actionButton busy label danger msg =
    button
        [ class
            (if danger then
                "btn ghost danger"

             else
                "btn ghost"
            )
        , disabled busy
        , onClick msg
        ]
        [ text label ]


metaTag : String -> Html Msg
metaTag fragment =
    span [ class "tag" ] [ text fragment ]


metaFragments : Task -> List String
metaFragments task =
    List.filterMap identity
        [ Just (Maybe.withDefault "@anywhere" task.context)
        , Just (Maybe.withDefault "energy open" task.energy)
        , Just
            (case task.timeEstimateMinutes of
                Just minutes ->
                    String.fromInt minutes ++ " min"

                Nothing ->
                    "time open"
            )
        , Maybe.map (\who -> "waiting on " ++ who) task.waitingOn
        , Maybe.map (\date -> "deferred until " ++ isoDate date) task.deferUntil
        ]


deferLabel : Maybe String -> String
deferLabel deferUntil =
    case deferUntil of
        Just date ->
            "Returns " ++ isoDate date

        Nothing ->
            "No return date"


{-| Spike shortcut: the JS page uses Intl.DateTimeFormat ("Jul 20, 2026").
Elm has no Intl; a faithful port would format via elm/time or a port.
Here we show the ISO date part — a known, deliberate deviation.
-}
isoDate : String -> String
isoDate =
    String.left 10


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
