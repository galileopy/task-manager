module Today exposing (main)

{-| Elm spike: port of app/views/today.js.

Mirrors the static page's markup exactly (same classes — the built Tailwind
app.css styles it): three count tiles (inbox/ready/overdue), then two panels
("Ready in the default context", "Overdue") each rendering the same row shape
with the ROW_ACTIONS.full preset (→ Next / → Waiting / → Someday / Done /
Drop, skipping whichever move matches the row's current status). Overdue rows
additionally show an age pill when the API sends `ageDays` (ready rows never
do — see today.js's `if (task.ageDays !== undefined)`).

Adaptation (mirrors Inbox.elm's #2): the JS "→ Waiting" action uses
`window.prompt("Waiting on whom?", …)`; here it reveals an inline input on the
row instead, submitted or cancelled explicitly — no imperative prompt.

Shared with the other list pages via Api.elm (Task/decoder/HTTP helpers) and
Ui.elm (meta tags, banner, empty state, busy-disable action button).
-}

import Api exposing (Task)
import Browser
import Html exposing (Html, article, button, div, form, header, input, section, span, strong, text)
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


type alias TodayData =
    { inboxCount : Int
    , ready : List Task
    , overdue : List Task
    }


{-| Which row currently has the inline "waiting on" prompt open — at most one,
matching the JS where only one row-level widget is shown at a time. -}
type WaitingUi
    = NoWaitingUi
    | WaitingOpen String String


type alias State =
    { inboxCount : Int
    , ready : List Task
    , overdue : List Task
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
    ( Loading, fetchToday )



-- UPDATE


type Msg
    = GotToday (Result Http.Error TodayData)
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
        GotToday (Ok data) ->
            ( Loaded
                { inboxCount = data.inboxCount
                , ready = data.ready
                , overdue = data.overdue
                , waitingUi = NoWaitingUi
                , busyId = Nothing
                , banner = Nothing
                }
            , Cmd.none
            )

        GotToday (Err err) ->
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
                        ( Loaded { state | waitingUi = WaitingOpen tid "" }, Cmd.none )

                NoWaitingUi ->
                    ( Loaded { state | waitingUi = WaitingOpen tid "" }, Cmd.none )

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
            ( Loaded state, fetchToday )

        Wrote (Err err) ->
            ( Loaded { state | busyId = Nothing, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        _ ->
            ( Loaded state, Cmd.none )



-- HTTP


fetchToday : Cmd Msg
fetchToday =
    Http.get { url = "/api/v1/tasks/today", expect = Http.expectJson GotToday todayDecoder }


todayDecoder : D.Decoder TodayData
todayDecoder =
    D.map3 TodayData
        (D.field "inboxCount" D.int)
        (D.field "ready" (D.list Api.taskDecoder))
        (D.field "overdue" (D.list Api.taskDecoder))



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading ->
            div [ class "toolbar" ] [ strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ case state.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        text ""
                , viewCounts state
                , section [ class "stack" ]
                    [ viewPanel "Ready in the default context" state.waitingUi state.busyId state.ready
                    , viewPanel "Overdue" state.waitingUi state.busyId state.overdue
                    ]
                ]


viewCounts : State -> Html Msg
viewCounts state =
    section [ class "grid gap-4 grid-cols-[repeat(auto-fit,minmax(180px,1fr))]" ]
        [ countTile "Inbox" state.inboxCount
        , countTile "Ready" (List.length state.ready)
        , countTile "Overdue" (List.length state.overdue)
        ]


countTile : String -> Int -> Html Msg
countTile label count =
    article [ class "p-5 border border-rule rounded-2 bg-bg" ]
        [ Html.p [ class "text-muted text-label font-semibold tracking-label leading-label mb-2 uppercase" ] [ text label ]
        , strong [ class "block mt-2 text-strong text-title leading-heading" ] [ text (String.fromInt count) ]
        ]


viewPanel : String -> WaitingUi -> Maybe String -> List Task -> Html Msg
viewPanel title waitingUi busyId tasks =
    div [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text title ] ]
        , div [ class "body list" ]
            (if List.isEmpty tasks then
                [ Ui.emptyState True "Nothing to show here." ]

             else
                List.map (viewTask waitingUi busyId) tasks
            )
        ]


viewTask : WaitingUi -> Maybe String -> Task -> Html Msg
viewTask waitingUi busyId task =
    let
        busy =
            busyId == Just task.id
    in
    article [ class "stack-tight" ]
        [ div [ class "text-h3 font-semibold text-strong" ] [ text task.title ]
        , div [ class "task-meta" ]
            (List.map Ui.metaTag (Ui.metaFragments task)
                ++ (case task.ageDays of
                        Just days ->
                            [ span [ class "pill warning" ] [ text (String.fromInt days ++ "d") ] ]

                        Nothing ->
                            []
                   )
            )
        , div [ class "row-actions inline-actions" ] (moveButtons busy task)
        , viewWaitingUi waitingUi task
        ]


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
