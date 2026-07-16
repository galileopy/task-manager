module Waiting exposing (main)

{-| Elm spike: port of app/views/waiting.js.

Mirrors the static page's markup exactly (same classes — the built Tailwind
app.css styles it): a flat list of tasks blocked elsewhere, each row showing
title, age (`Ui.ageLabel`), meta tags, a "Waiting on: <who>" line, and the
ROW_ACTIONS.full preset (→ Next / → Waiting / → Someday / Done / Drop,
skipping whichever move matches the row's current status — always "waiting"
here, so only →Next/→Someday/Done/Drop actually render).

Adaptation (mirrors Today.elm/Someday.elm/Inbox.elm): the JS "→ Waiting"
action (re-setting who it's waiting on) uses `window.prompt("Waiting on
whom?", …)`; here it reveals an inline input on the row instead.

Shared with the other list pages via Api.elm (Task/decoder/HTTP helpers) and
Ui.elm (meta tags, banner, empty state, busy-disable action button, age label).
-}

import Api exposing (Task)
import Browser
import Html exposing (Html, article, button, div, form, header, input, p, section, span, text)
import Html.Attributes exposing (class, placeholder, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Encode as E
import Ui



-- CONSTANTS (mirror shared/vocab.js STATUS)


statusNext : String
statusNext =
    "next"


statusWaiting : String
statusWaiting =
    "waiting"


statusSomeday : String
statusSomeday =
    "someday"



-- MODEL


{-| Which row currently has the inline "waiting on" prompt open. -}
type WaitingUi
    = NoWaitingUi
    | WaitingOpen String String


type alias State =
    { tasks : List Task
    , waitingUi : WaitingUi
    , busyId : Maybe String
    , banner : Maybe Ui.Banner
    }


type Model
    = Loading
    | Failed String
    | Loaded State


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, fetchWaiting )



-- UPDATE


type Msg
    = GotWaiting (Result Http.Error (List Task))
    | RunMove String String
    | ToggleWaiting String
    | SetWaitingValue String
    | SubmitWaiting String
    | CancelWaiting
    | RunDone String
    | RunDrop String
    | Wrote (Result Http.Error ())


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case msg of
        GotWaiting (Ok tasks) ->
            ( Loaded { tasks = tasks, waitingUi = NoWaitingUi, busyId = Nothing, banner = Nothing }, Cmd.none )

        GotWaiting (Err err) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        _ ->
            case model of
                Loaded state ->
                    updateLoaded msg state

                _ ->
                    ( model, Cmd.none )


updateLoaded : Msg -> State -> ( Model, Cmd Msg )
updateLoaded msg state =
    case msg of
        RunMove tid status ->
            ( Loaded { state | busyId = Just tid }
            , Api.patchTask Wrote tid (E.object [ ( "status", E.string status ) ])
            )

        ToggleWaiting tid ->
            case state.waitingUi of
                WaitingOpen openId _ ->
                    if openId == tid then
                        ( Loaded { state | waitingUi = NoWaitingUi }, Cmd.none )

                    else
                        ( Loaded { state | waitingUi = WaitingOpen tid (currentWaitingOn tid state.tasks) }, Cmd.none )

                NoWaitingUi ->
                    ( Loaded { state | waitingUi = WaitingOpen tid (currentWaitingOn tid state.tasks) }, Cmd.none )

        SetWaitingValue v ->
            case state.waitingUi of
                WaitingOpen tid _ ->
                    ( Loaded { state | waitingUi = WaitingOpen tid v }, Cmd.none )

                NoWaitingUi ->
                    ( Loaded state, Cmd.none )

        CancelWaiting ->
            ( Loaded { state | waitingUi = NoWaitingUi }, Cmd.none )

        SubmitWaiting tid ->
            case state.waitingUi of
                WaitingOpen openId who ->
                    if openId == tid && String.trim who /= "" then
                        ( Loaded { state | busyId = Just tid, waitingUi = NoWaitingUi }
                        , Api.patchTask Wrote
                            tid
                            (E.object
                                [ ( "status", E.string statusWaiting )
                                , ( "waitingOn", E.string (String.trim who) )
                                ]
                            )
                        )

                    else
                        ( Loaded state, Cmd.none )

                NoWaitingUi ->
                    ( Loaded state, Cmd.none )

        RunDone tid ->
            ( Loaded { state | busyId = Just tid }, Api.completeTask Wrote tid )

        RunDrop tid ->
            ( Loaded { state | busyId = Just tid }, Api.dropTask Wrote tid )

        Wrote (Ok ()) ->
            ( Loaded state, fetchWaiting )

        Wrote (Err err) ->
            ( Loaded { state | busyId = Nothing, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        _ ->
            ( Loaded state, Cmd.none )


currentWaitingOn : String -> List Task -> String
currentWaitingOn tid tasks =
    tasks
        |> List.filter (\t -> t.id == tid)
        |> List.head
        |> Maybe.andThen .waitingOn
        |> Maybe.withDefault ""



-- HTTP


fetchWaiting : Cmd Msg
fetchWaiting =
    Http.get { url = "/api/v1/tasks/waiting", expect = Http.expectJson GotWaiting (D.list Api.taskDecoder) }



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading ->
            Ui.emptyState True "Nothing is waiting right now."

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ case state.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        text ""
                , section [ class "list" ] (List.map (viewTask state.waitingUi state.busyId) state.tasks)
                , Ui.emptyState (List.isEmpty state.tasks) "Nothing is waiting right now."
                ]


viewTask : WaitingUi -> Maybe String -> Task -> Html Msg
viewTask waitingUi busyId task =
    let
        busy =
            busyId == Just task.id
    in
    article [ class "comment" ]
        [ header []
            [ span [ class "who" ] [ text task.title ]
            , span [ class "text-fg-2" ] [ text (Ui.ageLabel (Maybe.withDefault 0 task.ageDays)) ]
            ]
        , div [ class "body stack-tight" ]
            [ div [ class "task-meta" ] (List.map Ui.metaTag (Ui.metaFragments task))
            , p [ class "task-notes" ] [ text (waitingOnLabel task) ]
            , div [ class "row-actions inline-actions" ] (moveButtons busy task)
            , viewWaitingUi waitingUi task
            ]
        ]


waitingOnLabel : Task -> String
waitingOnLabel task =
    case task.waitingOn of
        Just who ->
            "Waiting on: " ++ who

        Nothing ->
            "Waiting on: not specified"


moveButtons : Bool -> Task -> List (Html Msg)
moveButtons busy task =
    List.filterMap identity
        [ if task.status /= statusNext then
            Just (Ui.actionButton busy "→ Next" False (RunMove task.id statusNext))

          else
            Nothing
        , if task.status /= statusWaiting then
            Just (Ui.actionButton busy "→ Waiting" False (ToggleWaiting task.id))

          else
            Nothing
        , if task.status /= statusSomeday then
            Just (Ui.actionButton busy "→ Someday" False (RunMove task.id statusSomeday))

          else
            Nothing
        , Just (Ui.actionButton busy "Done" False (RunDone task.id))
        , Just (Ui.actionButton busy "Drop" True (RunDrop task.id))
        ]


viewWaitingUi : WaitingUi -> Task -> Html Msg
viewWaitingUi waitingUi task =
    case waitingUi of
        WaitingOpen tid who ->
            if tid == task.id then
                form [ class "toolbar", onSubmit (SubmitWaiting task.id) ]
                    [ input
                        [ class "input"
                        , type_ "text"
                        , placeholder "Waiting on whom?"
                        , value who
                        , onInput SetWaitingValue
                        ]
                        []
                    , button [ class "btn", type_ "submit" ] [ text "Set" ]
                    , button [ class "btn ghost", type_ "button", onClick CancelWaiting ] [ text "Cancel" ]
                    ]

            else
                text ""

        NoWaitingUi ->
            text ""


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
