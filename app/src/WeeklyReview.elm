port module WeeklyReview exposing (main)

{-| Elm spike: port of app/views/weekly-review.js.

The two-tab wizard: "Get Clear" (inbox count + aging inbox list) and "Get
Current" (stuck projects, aging waiting/someday, projects overdue for
review). Tab switching is pure client-side state — no HTTP involved in the
switch itself, just a `GET /api/v1/reviews/weekly` report fetched once.

**localStorage adaptation** (per the phase's flags-in/port-out rule): the
JS reads/writes `localStorage['weekly-review-step']` directly. Elm has no
such access, so:

  - **flag in**: the host page reads the saved step before `Elm.init` and
    passes it as `flags.initialStep`.
  - **port out**: `setStep : String -> Cmd msg` fires on every tab switch;
    the host page subscribes and writes it to `localStorage`.

See the `<script type="module">` block in `weekly-review-elm.html` for the
host-side wiring of both.

No TaskList involvement — the aging lists here are read-only report rows
(no row actions), and "mark reviewed" is a project action, not a task one.
-}

import Api
import Browser
import Html exposing (Html, article, button, div, h1, header, p, section, span, text)
import Html.Attributes exposing (class, hidden)
import Html.Events exposing (onClick)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Json.Encode as E
import Ui



-- PORTS


port setStep : String -> Cmd msg



-- MODEL


stepClear : String
stepClear =
    "clear"


stepCurrent : String
stepCurrent =
    "current"


type alias ReviewTask =
    { title : String, meta : List String }


type alias ReviewProject =
    { id : String, name : String, status : String, outcome : Maybe String }


type alias Report =
    { inboxCount : Int
    , agingInbox : List ReviewTask
    , agingWaiting : List ReviewTask
    , agingSomeday : List ReviewTask
    , stuckProjects : List ReviewProject
    , overdueProjects : List ReviewProject
    }


type alias State =
    { step : String
    , report : Report
    }


type Model
    = Loading String
    | Failed String
    | Loaded State


type alias Flags =
    { initialStep : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    ( Loading flags.initialStep, fetchReport )



-- UPDATE


type Msg
    = GotReport (Result Http.Error Report)
    | Reloaded (Result Http.Error Report)
    | SetStep String
    | MarkReviewed String
    | MarkedReviewed (Result Http.Error ())


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotReport (Ok report), Loading step ) ->
            ( Loaded { step = step, report = report }, Cmd.none )

        ( GotReport (Err err), Loading _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( SetStep step, Loaded state ) ->
            ( Loaded { state | step = step }, setStep step )

        ( MarkReviewed projectId, Loaded _ ) ->
            ( model, markReviewed projectId )

        ( MarkedReviewed (Ok ()), Loaded _ ) ->
            ( model, fetchReportReload )

        ( MarkedReviewed (Err _), Loaded _ ) ->
            ( model, Cmd.none )

        ( Reloaded (Ok report), Loaded state ) ->
            ( Loaded { state | report = report }, Cmd.none )

        ( Reloaded (Err _), Loaded _ ) ->
            ( model, Cmd.none )

        _ ->
            ( model, Cmd.none )



-- HTTP


fetchReport : Cmd Msg
fetchReport =
    Api.getTasks GotReport reportEnvelopeDecoder "/api/v1/reviews/weekly"


fetchReportReload : Cmd Msg
fetchReportReload =
    Api.getTasks Reloaded reportEnvelopeDecoder "/api/v1/reviews/weekly"


markReviewed : String -> Cmd Msg
markReviewed projectId =
    Http.request
        { method = "PATCH"
        , headers = []
        , url = "/api/v1/projects/" ++ projectId
        , body = Http.jsonBody (E.object [ ( "markReviewedNow", E.bool True ) ])
        , expect = Http.expectWhatever MarkedReviewed
        , timeout = Nothing
        , tracker = Nothing
        }


reportEnvelopeDecoder : D.Decoder Report
reportEnvelopeDecoder =
    D.field "report" reportDecoder


reportDecoder : D.Decoder Report
reportDecoder =
    D.succeed Report
        |> required "inboxCount" D.int
        |> required "agingInbox" (D.list reviewTaskDecoder)
        |> required "agingWaiting" (D.list reviewTaskDecoder)
        |> required "agingSomeday" (D.list reviewTaskDecoder)
        |> required "stuckProjects" (D.list reviewProjectDecoder)
        |> required "overdueProjects" (D.list reviewProjectDecoder)


reviewTaskDecoder : D.Decoder ReviewTask
reviewTaskDecoder =
    D.map2 ReviewTask
        (D.field "title" D.string)
        (D.map Ui.metaFragments Api.taskDecoder)


reviewProjectDecoder : D.Decoder ReviewProject
reviewProjectDecoder =
    D.succeed ReviewProject
        |> required "id" D.string
        |> required "name" D.string
        |> required "status" D.string
        |> required "outcome" (D.nullable D.string)



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading _ ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ viewTabRow state.step
                , if state.step == stepClear then
                    viewClearStep state.report

                  else
                    viewCurrentStep state.report
                ]


viewTabRow : String -> Html Msg
viewTabRow step =
    div [ class "tab-row" ]
        [ button
            [ class ("tab" ++ activeClass (step == stepClear))
            , Html.Attributes.type_ "button"
            , onClick (SetStep stepClear)
            ]
            [ text "Get Clear" ]
        , button
            [ class ("tab" ++ activeClass (step == stepCurrent))
            , Html.Attributes.type_ "button"
            , onClick (SetStep stepCurrent)
            ]
            [ text "Get Current" ]
        ]


activeClass : Bool -> String
activeClass isActive =
    if isActive then
        " active"

    else
        ""


viewClearStep : Report -> Html Msg
viewClearStep report =
    section [ class "stack" ]
        [ div [ class "grid gap-4 grid-cols-[repeat(auto-fit,minmax(180px,1fr))]" ]
            [ Html.node "article"
                [ class "p-5 border border-rule rounded-2 bg-bg" ]
                [ p [ class "text-muted text-label font-semibold tracking-label leading-label mb-2 uppercase" ] [ text "Inbox to process" ]
                , Html.strong [ class "block mt-2 text-strong text-title leading-heading" ] [ text (String.fromInt report.inboxCount) ]
                ]
            ]
        , div [ class "panel" ]
            [ header [] [ span [ class "who" ] [ text "Aging inbox" ] ]
            , div [ class "body list" ] (viewTaskRows report.agingInbox)
            ]
        ]


viewCurrentStep : Report -> Html Msg
viewCurrentStep report =
    section [ class "stack" ]
        [ div [ class "panel" ]
            [ header [] [ span [ class "who" ] [ text "Stuck projects" ] ]
            , div [ class "body list" ] (viewProjectRows report.stuckProjects)
            ]
        , div [ class "grid gap-6 grid-cols-[repeat(auto-fit,minmax(240px,1fr))]" ]
            [ div [ class "panel" ]
                [ header [] [ span [ class "who" ] [ text "Aging waiting" ] ]
                , div [ class "body list compact" ] (viewTaskRows report.agingWaiting)
                ]
            , div [ class "panel" ]
                [ header [] [ span [ class "who" ] [ text "Aging someday" ] ]
                , div [ class "body list compact" ] (viewTaskRows report.agingSomeday)
                ]
            ]
        , div [ class "panel" ]
            [ header [] [ span [ class "who" ] [ text "Projects overdue for review" ] ]
            , div [ class "body list" ] (viewProjectRows report.overdueProjects)
            ]
        ]


viewTaskRows : List ReviewTask -> List (Html Msg)
viewTaskRows tasks =
    case tasks of
        [] ->
            [ Ui.emptyState True "Nothing flagged here." ]

        _ ->
            List.map viewTaskRow tasks


viewTaskRow : ReviewTask -> Html Msg
viewTaskRow task =
    article [ class "stack-tight" ]
        [ div [ class "text-h3 font-semibold text-strong" ] [ text task.title ]
        , div [ class "task-meta" ] (List.map Ui.metaTag task.meta)
        ]


viewProjectRows : List ReviewProject -> List (Html Msg)
viewProjectRows projects =
    case projects of
        [] ->
            [ Ui.emptyState True "Nothing flagged here." ]

        _ ->
            List.map viewProjectRow projects


viewProjectRow : ReviewProject -> Html Msg
viewProjectRow project =
    article [ class "comment" ]
        [ header []
            [ span [ class "who" ] [ text project.name ]
            , span [ class "pill warn" ] [ text project.status ]
            ]
        , div [ class "body stack-tight" ]
            [ p [ class "text-fg-2" ] [ text (Maybe.withDefault "No outcome yet." project.outcome) ]
            , div [ class "actions" ]
                [ button [ class "btn", Html.Attributes.type_ "button", onClick (MarkReviewed project.id) ] [ text "Mark reviewed" ] ]
            ]
        ]


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
