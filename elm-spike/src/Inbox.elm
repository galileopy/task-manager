module Inbox exposing (main)

{-| Elm spike: port of app/views/inbox.js — the app's most stateful page.

Mirrors the static page's markup/classes (the built Tailwind app.css styles it)
and reproduces the inbox behaviour: the item list with per-row actions, the
inline tick-date form, and the clarify modal with its conditional controls
(status options derived from "actionable", the waiting-on field, the "Do it now"
shortcut). base.js still runs on the host page for nav/theme/palette; Elm owns
the list + modal region.

All write actions are implemented as HTTP commands but are NOT exercised here.

Shared with Tickler.elm via Api.elm (Task type/decoder/HTTP helpers), Ui.elm
(meta tags, banner, empty state), and Dates.elm (date formatting).

Adaptations away from browser APIs Elm lacks (each also flagged inline):

1.  `autoclarify=1` querystring — passed in as a **flag** from the host page
    (`Browser.element` flags) instead of read via `window.location.search`.
2.  `window.prompt(...)` for "Defer until" — replaced with an **inline input
    field** revealed on the row (idiomatic Elm; no imperative prompt).
3.  Focus management (`tickDate.focus()`) — done with **Browser.Dom.focus** run
    as a Task, matching the JS focus-on-reveal behaviour.

-}

import Api exposing (Task)
import Browser
import Browser.Dom as Dom
import Dates
import Html exposing (Html, article, button, div, form, h2, header, input, label, option, section, select, span, strong, text, textarea)
import Html.Attributes as A exposing (class, disabled, for, hidden, id, name, selected, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit, stopPropagationOn)
import Http
import Json.Decode as D
import Json.Encode as E
import Task
import Ui



-- CONSTANTS (mirror inbox.js + shared/vocab.js STATUS)


doNowMaxMinutes : Int
doNowMaxMinutes =
    2


statusNext : String
statusNext =
    "next"


statusWaiting : String
statusWaiting =
    "waiting"


statusSomeday : String
statusSomeday =
    "someday"


statusDropped : String
statusDropped =
    "dropped"



-- MODEL


type alias Project =
    { id : String, name : String }


type alias Context =
    { label : String, archivedAt : Maybe String }


type alias Bundle =
    { items : List Task, projects : List Project, contexts : List Context }


{-| Which inline row widget is currently open (only one at a time, matching the
JS where a fresh render clears prior state). Holds the row id + the field value.
-}
type RowUi
    = NoRowUi
    | TickOpen String String
    | DeferOpen String String


type alias Clarify =
    { taskId : String
    , title : String
    , actionable : String
    , status : String
    , projectId : String
    , context : String
    , energy : String
    , timeEstimate : String
    , waitingOn : String
    , notes : String
    , tickDate : String
    , banner : Maybe Ui.Banner
    }


type alias State =
    { items : List Task
    , projects : List Project
    , contexts : List Context
    , banner : Maybe Ui.Banner
    , rowUi : RowUi
    , modal : Maybe Clarify
    , autoclarify : Bool
    }


type Model
    = Loading Bool
    | Failed String
    | Loaded State



-- FLAGS: the raw querystring from the host page (adaptation #1)


type alias Flags =
    { search : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    ( Loading (hasAutoclarify flags.search), loadBundle )


{-| Adaptation #1: parse `autoclarify=1` out of the querystring flag instead of
reading window.location.search inside the app.
-}
hasAutoclarify : String -> Bool
hasAutoclarify search =
    search
        |> String.dropLeft 1
        |> String.split "&"
        |> List.any (\pair -> pair == "autoclarify=1")



-- UPDATE


type Msg
    = GotBundle (Result Http.Error Bundle)
    | NoOp
      -- row actions
    | ToggleTick String
    | CancelTick
    | SetTickDate String
    | SubmitRowTick String
    | ToggleDefer String
    | SetDeferValue String
    | SubmitRowDefer String
    | RowDone String
    | RowDelete String
    | OpenClarify Task
      -- clarify modal fields
    | CloseModal
    | SetActionable String
    | SetStatus String
    | SetProject String
    | SetContext String
    | SetEnergy String
    | SetTimeEstimate String
    | SetWaitingOn String
    | SetNotes String
    | SetTickDateModal String
      -- clarify modal actions
    | SubmitClarify
    | DoItNow
    | Tickle
    | ModalDone
    | Skip
      -- HTTP results
    | Wrote (Result Http.Error ())
    | WroteThenComplete String (Result Http.Error ())


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotBundle (Ok bundle), Loading auto ) ->
            let
                state =
                    { items = bundle.items
                    , projects = bundle.projects
                    , contexts = bundle.contexts
                    , banner = Nothing
                    , rowUi = NoRowUi
                    , modal = Nothing
                    , autoclarify = auto
                    }
            in
            case ( auto, bundle.items ) of
                ( True, first :: _ ) ->
                    ( Loaded { state | modal = Just (openClarifyFor first) }, Cmd.none )

                _ ->
                    ( Loaded state, Cmd.none )

        ( GotBundle (Ok bundle), Loaded state ) ->
            -- a reload after a write: refresh data, keep modal closed
            ( Loaded
                { state
                    | items = bundle.items
                    , projects = bundle.projects
                    , contexts = bundle.contexts
                    , rowUi = NoRowUi
                }
            , Cmd.none
            )

        ( GotBundle (Err err), _ ) ->
            case model of
                Loaded state ->
                    ( Loaded { state | banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

                _ ->
                    ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( _, Loaded state ) ->
            updateLoaded msg state

        _ ->
            ( model, Cmd.none )


updateLoaded : Msg -> State -> ( Model, Cmd Msg )
updateLoaded msg state =
    case msg of
        NoOp ->
            ( Loaded state, Cmd.none )

        ToggleTick tid ->
            case state.rowUi of
                TickOpen openId _ ->
                    if openId == tid then
                        ( Loaded { state | rowUi = NoRowUi }, Cmd.none )

                    else
                        ( Loaded { state | rowUi = TickOpen tid "" }, focus "row-tick-date" )

                _ ->
                    ( Loaded { state | rowUi = TickOpen tid "" }, focus "row-tick-date" )

        CancelTick ->
            ( Loaded { state | rowUi = NoRowUi }, Cmd.none )

        SetTickDate v ->
            ( Loaded { state | rowUi = mapRowValue v state.rowUi }, Cmd.none )

        SubmitRowTick tid ->
            case state.rowUi of
                TickOpen openId date ->
                    if openId == tid && date /= "" then
                        ( Loaded state, Api.tickTask Wrote tid date )

                    else
                        ( Loaded state, Cmd.none )

                _ ->
                    ( Loaded state, Cmd.none )

        ToggleDefer tid ->
            case state.rowUi of
                DeferOpen openId _ ->
                    if openId == tid then
                        ( Loaded { state | rowUi = NoRowUi }, Cmd.none )

                    else
                        ( openDefer state tid, focus "row-defer-input" )

                _ ->
                    ( openDefer state tid, focus "row-defer-input" )

        SetDeferValue v ->
            ( Loaded { state | rowUi = mapRowValue v state.rowUi }, Cmd.none )

        SubmitRowDefer tid ->
            case state.rowUi of
                DeferOpen openId raw ->
                    if openId == tid then
                        ( Loaded state, deferCmd tid (String.trim raw) )

                    else
                        ( Loaded state, Cmd.none )

                _ ->
                    ( Loaded state, Cmd.none )

        RowDone tid ->
            ( Loaded state, Api.completeTask Wrote tid )

        RowDelete tid ->
            ( Loaded state, Api.dropTask Wrote tid )

        OpenClarify task ->
            ( Loaded { state | modal = Just (openClarifyFor task) }, Cmd.none )

        CloseModal ->
            ( Loaded { state | modal = Nothing }, Cmd.none )

        Skip ->
            case state.modal of
                Just clarify ->
                    case nextItemAfter clarify.taskId state.items of
                        Just next ->
                            ( Loaded { state | modal = Just (openClarifyFor next) }, Cmd.none )

                        Nothing ->
                            ( Loaded
                                { state
                                    | modal = Nothing
                                    , banner = Just (Ui.success "Reached the end of the inbox — skipped items remain for next time.")
                                }
                            , Cmd.none
                            )

                Nothing ->
                    ( Loaded state, Cmd.none )

        Wrote (Ok ()) ->
            ( Loaded { state | modal = Nothing }, loadBundle )

        Wrote (Err err) ->
            ( Loaded (setBanner state (Ui.warn (Api.httpErrorLabel err))), Cmd.none )

        WroteThenComplete tid (Ok ()) ->
            ( Loaded state, Api.completeTask Wrote tid )

        WroteThenComplete _ (Err err) ->
            ( Loaded (setBanner state (Ui.warn (Api.httpErrorLabel err))), Cmd.none )

        _ ->
            case state.modal of
                Just clarify ->
                    updateModal msg state clarify

                Nothing ->
                    ( Loaded state, Cmd.none )


{-| Modal-field + modal-action messages, dispatched only when a modal is open. -}
updateModal : Msg -> State -> Clarify -> ( Model, Cmd Msg )
updateModal msg state clarify =
    let
        set c =
            ( Loaded { state | modal = Just c }, Cmd.none )
    in
    case msg of
        SetActionable v ->
            let
                options =
                    statusOptionsFor v

                keep =
                    if List.any (\( sv, _ ) -> sv == clarify.status) options then
                        clarify.status

                    else
                        options |> List.head |> Maybe.map Tuple.first |> Maybe.withDefault statusNext
            in
            set { clarify | actionable = v, status = keep }

        SetStatus v ->
            set { clarify | status = v }

        SetProject v ->
            set { clarify | projectId = v }

        SetContext v ->
            set { clarify | context = v }

        SetEnergy v ->
            set { clarify | energy = v }

        SetTimeEstimate v ->
            set { clarify | timeEstimate = v }

        SetWaitingOn v ->
            set { clarify | waitingOn = v }

        SetNotes v ->
            set { clarify | notes = v }

        SetTickDateModal v ->
            set { clarify | tickDate = v }

        SubmitClarify ->
            ( Loaded state, Api.patchTask Wrote clarify.taskId (clarifyPayload clarify clarify.status Nothing) )

        DoItNow ->
            -- PATCH (status=next, default 2-min estimate) then POST /complete.
            ( Loaded state
            , Api.patchTask (WroteThenComplete clarify.taskId)
                clarify.taskId
                (clarifyPayload clarify statusNext (Just doNowMaxMinutes))
            )

        Tickle ->
            if clarify.tickDate == "" then
                set { clarify | banner = Just (Ui.warn "Pick a tickler date first.") }

            else
                ( Loaded state, Api.tickTask Wrote clarify.taskId clarify.tickDate )

        ModalDone ->
            ( Loaded state, Api.completeTask Wrote clarify.taskId )

        _ ->
            ( Loaded state, Cmd.none )



-- STATE HELPERS


setBanner : State -> Ui.Banner -> State
setBanner state banner =
    case state.modal of
        Just clarify ->
            { state | modal = Just { clarify | banner = Just banner } }

        Nothing ->
            { state | banner = Just banner }


mapRowValue : String -> RowUi -> RowUi
mapRowValue v rowUi =
    case rowUi of
        TickOpen tid _ ->
            TickOpen tid v

        DeferOpen tid _ ->
            DeferOpen tid v

        NoRowUi ->
            NoRowUi


openDefer : State -> String -> Model
openDefer state tid =
    let
        existing =
            state.items
                |> List.filter (\t -> t.id == tid)
                |> List.head
                |> Maybe.andThen .deferUntil
                |> Maybe.withDefault ""
    in
    Loaded { state | rowUi = DeferOpen tid existing }


openClarifyFor : Task -> Clarify
openClarifyFor task =
    { taskId = task.id
    , title = task.title
    , actionable = "yes"
    , status = statusNext
    , projectId = ""
    , context = ""
    , energy = ""
    , timeEstimate = ""
    , waitingOn = ""
    , notes = ""
    , tickDate = ""
    , banner = Nothing
    }


nextItemAfter : String -> List Task -> Maybe Task
nextItemAfter tid items =
    case items of
        a :: b :: rest ->
            if a.id == tid then
                Just b

            else
                nextItemAfter tid (b :: rest)

        _ ->
            Nothing


statusOptionsFor : String -> List ( String, String )
statusOptionsFor actionable =
    if actionable == "yes" then
        [ ( statusNext, "Next action" ), ( statusWaiting, "Waiting on" ) ]

    else
        [ ( statusSomeday, "Someday / Maybe" ), ( statusDropped, "Drop" ) ]


isDoNowEligible : Clarify -> Bool
isDoNowEligible clarify =
    if clarify.status == statusDropped then
        False

    else
        case String.toInt clarify.timeEstimate of
            Just minutes ->
                minutes <= doNowMaxMinutes

            Nothing ->
                False


focus : String -> Cmd Msg
focus domId =
    Task.attempt (\_ -> NoOp) (Dom.focus domId)



-- HTTP


loadBundle : Cmd Msg
loadBundle =
    Task.attempt GotBundle
        (Task.map3 Bundle
            (getTask "/api/v1/tasks/inbox" (D.field "items" (D.list Api.taskDecoder)))
            (getTask "/api/v1/projects" (D.list projectDecoder))
            (getTask "/api/v1/contexts?include_archived=true" (D.list contextDecoder))
        )


getTask : String -> D.Decoder a -> Task.Task Http.Error a
getTask url decoder =
    Http.task
        { method = "GET"
        , headers = []
        , url = url
        , body = Http.emptyBody
        , resolver = Http.stringResolver (jsonResolver decoder)
        , timeout = Nothing
        }


jsonResolver : D.Decoder a -> Http.Response String -> Result Http.Error a
jsonResolver decoder response =
    case response of
        Http.GoodStatus_ _ body ->
            case D.decodeString decoder body of
                Ok value ->
                    Ok value

                Err err ->
                    Err (Http.BadBody (D.errorToString err))

        Http.BadStatus_ meta _ ->
            Err (Http.BadStatus meta.statusCode)

        Http.Timeout_ ->
            Err Http.Timeout

        Http.NetworkError_ ->
            Err Http.NetworkError

        Http.BadUrl_ url ->
            Err (Http.BadUrl url)


projectDecoder : D.Decoder Project
projectDecoder =
    D.map2 Project
        (D.field "id" D.string)
        (D.field "name" D.string)


contextDecoder : D.Decoder Context
contextDecoder =
    D.map2 Context
        (D.field "label" D.string)
        (D.field "archivedAt" (D.nullable D.string))


deferCmd : String -> String -> Cmd Msg
deferCmd tid trimmed =
    Api.patchTask Wrote
        tid
        (E.object
            [ ( "deferUntil"
              , if trimmed == "" then
                    E.null

                else
                    E.string trimmed
              )
            ]
        )


{-| Mirrors clarifyPayload() in inbox.js. `defaultMinutes` is used only when the
time-estimate field is empty (the Do-it-now path passes Just 2). -}
clarifyPayload : Clarify -> String -> Maybe Int -> E.Value
clarifyPayload clarify status defaultMinutes =
    let
        nullable v =
            if String.trim v == "" then
                E.null

            else
                E.string (String.trim v)

        minutes =
            case String.toInt clarify.timeEstimate of
                Just n ->
                    E.int n

                Nothing ->
                    case defaultMinutes of
                        Just d ->
                            E.int d

                        Nothing ->
                            E.null
    in
    E.object
        [ ( "status", E.string status )
        , ( "projectId", nullable clarify.projectId )
        , ( "context", nullable clarify.context )
        , ( "energy", nullable clarify.energy )
        , ( "timeEstimateMinutes", minutes )
        , ( "waitingOn", nullable clarify.waitingOn )
        , ( "notes", nullable clarify.notes )
        ]



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading _ ->
            div [ class "toolbar" ] [ strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div []
                [ viewToolbar state
                , viewBanner state.banner
                , section [ class "list" ] (List.map (viewTask state.rowUi) state.items)
                , Ui.emptyState (List.isEmpty state.items) "The inbox is clear."
                , viewModal state
                ]


viewToolbar : State -> Html Msg
viewToolbar state =
    div [ class "toolbar" ]
        [ strong []
            [ text (String.fromInt (List.length state.items) ++ " items awaiting clarification") ]
        ]


viewBanner : Maybe Ui.Banner -> Html Msg
viewBanner banner =
    case banner of
        Just b ->
            Ui.bannerView b

        Nothing ->
            Ui.hiddenBannerView


viewTask : RowUi -> Task -> Html Msg
viewTask rowUi task =
    article [ class "comment" ]
        [ header []
            [ span [ class "who" ] [ text task.title ]
            , span [ class "text-fg-2" ] [ text (Dates.format task.createdAt) ]
            ]
        , div [ class "body stack-tight" ]
            [ div [ class "task-meta" ] (List.map Ui.metaTag (Ui.metaFragments task))
            , div [ class "actions" ]
                [ button [ class "btn", type_ "button", onClick (OpenClarify task) ] [ text "Clarify" ]
                , button [ class "btn ghost", type_ "button", onClick (ToggleTick task.id) ] [ text "Tick" ]
                , button [ class "btn ghost", type_ "button", onClick (RowDone task.id) ] [ text "Done" ]
                , button [ class "btn ghost", type_ "button", onClick (ToggleDefer task.id) ] [ text "Defer" ]
                , button [ class "btn danger", type_ "button", onClick (RowDelete task.id) ] [ text "Delete" ]
                ]
            , viewRowUi rowUi task
            ]
        ]


viewRowUi : RowUi -> Task -> Html Msg
viewRowUi rowUi task =
    case rowUi of
        TickOpen tid date ->
            if tid == task.id then
                form [ class "toolbar", onSubmit (SubmitRowTick task.id) ]
                    [ input
                        [ class "input"
                        , id "row-tick-date"
                        , type_ "date"
                        , A.required True
                        , value date
                        , onInput SetTickDate
                        ]
                        []
                    , button [ class "btn", type_ "submit" ] [ text "Set reminder" ]
                    , button [ class "btn ghost", type_ "button", onClick CancelTick ] [ text "Cancel" ]
                    ]

            else
                text ""

        DeferOpen tid raw ->
            -- Adaptation #2: inline input replacing window.prompt("Defer until…").
            if tid == task.id then
                form [ class "toolbar", onSubmit (SubmitRowDefer task.id) ]
                    [ input
                        [ class "input"
                        , id "row-defer-input"
                        , type_ "text"
                        , A.placeholder "Defer until (ISO-8601, blank to clear)"
                        , value raw
                        , onInput SetDeferValue
                        ]
                        []
                    , button [ class "btn", type_ "submit" ] [ text "Defer" ]
                    , button [ class "btn ghost", type_ "button", onClick CancelTick ] [ text "Cancel" ]
                    ]

            else
                text ""

        NoRowUi ->
            text ""



-- MODAL VIEW


viewModal : State -> Html Msg
viewModal state =
    case state.modal of
        Nothing ->
            div [ class "modal-backdrop", hidden True ] []

        Just clarify ->
            div
                [ class "modal-backdrop"
                , onClick CloseModal -- backdrop click closes (button stopPropagation via inner onClick set)
                ]
                [ div
                    [ class "w-[min(720px,100%)] max-h-[90vh] overflow-auto border border-solid border-rule rounded-3 bg-bg [box-shadow:var(--shadow-lg)]"
                    , stopPropagationOn "click" (D.succeed ( NoOp, True ))
                    ]
                    [ modalHeader clarify
                    , div [ class "stack p-5" ]
                        [ viewModalBanner clarify.banner
                        , clarifyForm state clarify
                        ]
                    ]
                ]


modalHeader : Clarify -> Html Msg
modalHeader clarify =
    header [ class "sticky top-0 bg-bg-2 py-4 px-5 flex justify-between items-center [border-bottom:1px_solid_var(--color-rule)]" ]
        [ div [ class "stack-tight" ]
            [ Html.p [ class "text-muted text-label font-semibold tracking-label leading-label mb-2 uppercase" ] [ text "Clarify task" ]
            , h2 [] [ text clarify.title ]
            ]
        , button [ class "btn ghost", type_ "button", onClick CloseModal ] [ text "Close" ]
        ]


viewModalBanner : Maybe Ui.Banner -> Html Msg
viewModalBanner banner =
    case banner of
        Just b ->
            Ui.bannerView b

        Nothing ->
            Ui.hiddenBannerView


clarifyForm : State -> Clarify -> Html Msg
clarifyForm state clarify =
    form [ class "form-grid", onSubmit SubmitClarify ]
        [ field "actionable"
            "Is it actionable?"
            [ selectInput SetActionable
                clarify.actionable
                [ ( "yes", "Yes" ), ( "no", "No" ) ]
            ]
        , field "status"
            "Outcome"
            [ selectInput SetStatus clarify.status (statusOptionsFor clarify.actionable) ]
        , div [ class "form-grid columns-2" ]
            [ field "projectId"
                "Project"
                [ selectInput SetProject clarify.projectId (( "", "No project" ) :: List.map (\p -> ( p.id, p.name )) state.projects) ]
            , field "context"
                "Context"
                [ selectInput SetContext
                    clarify.context
                    (( "", "No context" )
                        :: (state.contexts
                                |> List.filter (\c -> c.archivedAt == Nothing)
                                |> List.map (\c -> ( c.label, c.label ))
                           )
                    )
                ]
            ]
        , div [ class "form-grid columns-2" ]
            [ field "energy"
                "Energy"
                [ selectInput SetEnergy
                    clarify.energy
                    [ ( "", "Open" ), ( "low", "Low" ), ( "medium", "Medium" ), ( "high", "High" ) ]
                ]
            , field "timeEstimateMinutes"
                "Time estimate (minutes)"
                [ input
                    [ class "input", id "timeEstimateMinutes", name "timeEstimateMinutes", type_ "number", A.min "1", value clarify.timeEstimate, onInput SetTimeEstimate ]
                    []
                ]
            ]
        , div [ class ("field" ++ hideUnless (clarify.status == statusWaiting)) ]
            [ label [ for "waitingOn" ] [ text "Waiting on" ]
            , input [ class "input", id "waitingOn", name "waitingOn", type_ "text", value clarify.waitingOn, onInput SetWaitingOn ] []
            ]
        , field "notes"
            "Notes"
            [ textarea [ class "input", id "notes", name "notes", value clarify.notes, onInput SetNotes ] [] ]
        , field "tickDate"
            "Tickler date (optional — resurfaces on this day)"
            [ input [ class "input", id "tickDate", name "tickDate", type_ "date", value clarify.tickDate, onInput SetTickDateModal ] [] ]
        , div [ class "actions" ]
            [ button [ class "btn", type_ "submit" ] [ text "Save clarification" ]
            , button
                [ class ("btn ghost" ++ hideUnless (isDoNowEligible clarify))
                , type_ "button"
                , onClick DoItNow
                ]
                [ text "Do it now" ]
            , button [ class "btn ghost", type_ "button", onClick Tickle ] [ text "Tickle" ]
            , button [ class "btn ghost", type_ "button", onClick ModalDone ] [ text "Done" ]
            , button [ class "btn ghost", type_ "button", onClick Skip ] [ text "Skip" ]
            ]
        ]


field : String -> String -> List (Html Msg) -> Html Msg
field fieldId labelText controls =
    div [ class "field" ]
        (label [ for fieldId ] [ text labelText ] :: controls)


selectInput : (String -> Msg) -> String -> List ( String, String ) -> Html Msg
selectInput toMsg current options =
    select [ class "input", onInput toMsg ]
        (List.map
            (\( v, l ) -> option [ value v, selected (v == current) ] [ text l ])
            options
        )


hideUnless : Bool -> String
hideUnless shown =
    if shown then
        ""

    else
        " hidden"



-- MAIN


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
