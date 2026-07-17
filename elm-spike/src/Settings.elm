module Settings exposing (main)

{-| Elm spike: port of app/views/settings.js.

Two panels: the threshold/default-context form (PATCH `/api/v1/settings`)
and the context list (create/rename/archive/reorder, all PATCH/POST against
`/api/v1/contexts`). No localStorage is used by this page (unlike
WeeklyReview's step persistence) — settings.js reads/writes only through the
`api` helper, so this port has no flags-in/port-out to document.

Form-centric page (per the phase note) — no TaskList involvement.
-}

import Api
import Browser
import Html exposing (Html, button, div, form, header, input, label, option, section, select, span, text)
import Html.Attributes exposing (class, disabled, for, hidden, id, placeholder, selected, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Encode as E
import Task
import Ui



-- MODEL


type alias Context =
    { id : String
    , label : String
    , archivedAt : Maybe String
    , sortOrder : Int
    }


type alias Thresholds =
    { defaultContext : String
    , inboxAgeThresholdDays : String
    , waitingAgeThresholdDays : String
    , somedayAgeThresholdDays : String
    }


type alias State =
    { contexts : List Context
    , thresholds : Thresholds
    , newContextLabel : String
    , banner : Maybe Ui.Banner
    , busy : Bool
    }


type Model
    = Loading
    | Failed String
    | Loaded State


init : () -> ( Model, Cmd Msg )
init _ =
    ( Loading, loadBoot )



-- UPDATE


type Msg
    = GotBoot (Result Http.Error ( List Context, Thresholds ))
    | Reloaded (Result Http.Error ( List Context, Thresholds ))
    | SetDefaultContext String
    | SetInboxThreshold String
    | SetWaitingThreshold String
    | SetSomedayThreshold String
    | SubmitThresholds
    | ThresholdsSaved (Result Http.Error ())
    | SetNewContextLabel String
    | SubmitNewContext
    | ContextSaved (Result Http.Error ())
    | RenameContext String String
    | SaveRename String
    | ArchiveContext String
    | MoveUp String Int
    | MoveDown String Int


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotBoot (Ok ( contexts, thresholds )), _ ) ->
            ( Loaded
                { contexts = contexts
                , thresholds = thresholds
                , newContextLabel = ""
                , banner = Nothing
                , busy = False
                }
            , Cmd.none
            )

        ( GotBoot (Err err), _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( Reloaded (Ok ( contexts, thresholds )), Loaded state ) ->
            ( Loaded { state | contexts = contexts, thresholds = thresholds, busy = False }, Cmd.none )

        ( Reloaded (Err err), Loaded state ) ->
            ( Loaded { state | busy = False, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        ( _, Loaded state ) ->
            updateLoaded msg state

        _ ->
            ( model, Cmd.none )


updateLoaded : Msg -> State -> ( Model, Cmd Msg )
updateLoaded msg state =
    case msg of
        SetDefaultContext v ->
            ( Loaded (mapThresholds (\t -> { t | defaultContext = v }) state), Cmd.none )

        SetInboxThreshold v ->
            ( Loaded (mapThresholds (\t -> { t | inboxAgeThresholdDays = v }) state), Cmd.none )

        SetWaitingThreshold v ->
            ( Loaded (mapThresholds (\t -> { t | waitingAgeThresholdDays = v }) state), Cmd.none )

        SetSomedayThreshold v ->
            ( Loaded (mapThresholds (\t -> { t | somedayAgeThresholdDays = v }) state), Cmd.none )

        SubmitThresholds ->
            ( Loaded { state | busy = True }, saveThresholds state.thresholds )

        ThresholdsSaved (Ok ()) ->
            ( Loaded { state | banner = Nothing }, reload )

        ThresholdsSaved (Err err) ->
            ( Loaded { state | busy = False, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        SetNewContextLabel v ->
            ( Loaded { state | newContextLabel = v }, Cmd.none )

        SubmitNewContext ->
            case String.trim state.newContextLabel of
                "" ->
                    ( Loaded { state | banner = Just (Ui.warn "Enter a context label.") }, Cmd.none )

                label ->
                    ( Loaded { state | busy = True }, createContext label )

        ContextSaved (Ok ()) ->
            ( Loaded { state | newContextLabel = "", banner = Nothing }, reload )

        ContextSaved (Err err) ->
            ( Loaded { state | busy = False, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        RenameContext contextId label ->
            ( Loaded { state | contexts = renameLocal state.contexts contextId label }, Cmd.none )

        SaveRename contextId ->
            case findContext state.contexts contextId of
                Just context ->
                    ( Loaded { state | busy = True }, patchContext contextId (E.object [ ( "label", E.string (String.trim context.label) ) ]) )

                Nothing ->
                    ( Loaded state, Cmd.none )

        ArchiveContext contextId ->
            ( Loaded { state | busy = True }, patchContext contextId (E.object [ ( "archived", E.bool True ) ]) )

        MoveUp contextId sortOrder ->
            ( Loaded { state | busy = True }, patchContext contextId (E.object [ ( "sortOrder", E.int (max 1 (sortOrder - 1)) ) ]) )

        MoveDown contextId sortOrder ->
            ( Loaded { state | busy = True }, patchContext contextId (E.object [ ( "sortOrder", E.int (sortOrder + 1) ) ]) )

        _ ->
            ( Loaded state, Cmd.none )


mapThresholds : (Thresholds -> Thresholds) -> State -> State
mapThresholds f state =
    { state | thresholds = f state.thresholds }


renameLocal : List Context -> String -> String -> List Context
renameLocal contexts contextId label =
    List.map
        (\c ->
            if c.id == contextId then
                { c | label = label }

            else
                c
        )
        contexts


findContext : List Context -> String -> Maybe Context
findContext contexts contextId =
    contexts |> List.filter (\c -> c.id == contextId) |> List.head



-- HTTP


loadBoot : Cmd Msg
loadBoot =
    Task.attempt GotBoot bootTask


reload : Cmd Msg
reload =
    Task.attempt Reloaded bootTask


bootTask : Task.Task Http.Error ( List Context, Thresholds )
bootTask =
    Task.map2 Tuple.pair
        (httpGetTask "/api/v1/contexts?include_archived=true" (D.list contextDecoder))
        (httpGetTask "/api/v1/settings" thresholdsDecoder)


httpGetTask : String -> D.Decoder a -> Task.Task Http.Error a
httpGetTask url decoder =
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


contextDecoder : D.Decoder Context
contextDecoder =
    D.map4 Context
        (D.field "id" D.string)
        (D.field "label" D.string)
        (D.field "archivedAt" (D.nullable D.string))
        (D.field "sortOrder" D.int)


thresholdsDecoder : D.Decoder Thresholds
thresholdsDecoder =
    D.map4 Thresholds
        (D.field "defaultContext" (D.oneOf [ D.string, D.null "" ]))
        (D.field "inboxAgeThresholdDays" (D.map String.fromInt D.int))
        (D.field "waitingAgeThresholdDays" (D.map String.fromInt D.int))
        (D.field "somedayAgeThresholdDays" (D.map String.fromInt D.int))


saveThresholds : Thresholds -> Cmd Msg
saveThresholds thresholds =
    let
        nullableString v =
            if String.trim v == "" then
                E.null

            else
                E.string (String.trim v)

        intOr0 v =
            E.int (Maybe.withDefault 0 (String.toInt v))
    in
    Http.request
        { method = "PATCH"
        , headers = []
        , url = "/api/v1/settings"
        , body =
            Http.jsonBody
                (E.object
                    [ ( "defaultContext", nullableString thresholds.defaultContext )
                    , ( "inboxAgeThresholdDays", intOr0 thresholds.inboxAgeThresholdDays )
                    , ( "waitingAgeThresholdDays", intOr0 thresholds.waitingAgeThresholdDays )
                    , ( "somedayAgeThresholdDays", intOr0 thresholds.somedayAgeThresholdDays )
                    ]
                )
        , expect = Http.expectWhatever ThresholdsSaved
        , timeout = Nothing
        , tracker = Nothing
        }


createContext : String -> Cmd Msg
createContext label =
    Http.post
        { url = "/api/v1/contexts"
        , body = Http.jsonBody (E.object [ ( "label", E.string label ) ])
        , expect = Http.expectWhatever ContextSaved
        }


patchContext : String -> E.Value -> Cmd Msg
patchContext contextId body =
    Http.request
        { method = "PATCH"
        , headers = []
        , url = "/api/v1/contexts/" ++ contextId
        , body = Http.jsonBody body
        , expect = Http.expectWhatever ContextSaved
        , timeout = Nothing
        , tracker = Nothing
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
                [ viewThresholdsPanel state
                , viewContextsPanel state
                ]


viewThresholdsPanel : State -> Html Msg
viewThresholdsPanel state =
    section [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text "Thresholds" ] ]
        , div [ class "body" ]
            [ form [ class "form-grid", onSubmit SubmitThresholds ]
                [ div [ class "form-grid columns-2" ]
                    [ field "defaultContext"
                        "Default context"
                        [ select [ class "input", id "defaultContext", onInput SetDefaultContext ]
                            (option [ value "", selected (state.thresholds.defaultContext == "") ] [ text "No default context" ]
                                :: (state.contexts
                                        |> List.filter (\c -> c.archivedAt == Nothing)
                                        |> List.map
                                            (\c ->
                                                option [ value c.label, selected (c.label == state.thresholds.defaultContext) ] [ text c.label ]
                                            )
                                   )
                            )
                        ]
                    , field "inboxAgeThresholdDays"
                        "Inbox age threshold (days)"
                        [ input
                            [ class "input"
                            , id "inboxAgeThresholdDays"
                            , type_ "number"
                            , Html.Attributes.min "1"
                            , value state.thresholds.inboxAgeThresholdDays
                            , onInput SetInboxThreshold
                            ]
                            []
                        ]
                    ]
                , div [ class "form-grid columns-2" ]
                    [ field "waitingAgeThresholdDays"
                        "Waiting age threshold (days)"
                        [ input
                            [ class "input"
                            , id "waitingAgeThresholdDays"
                            , type_ "number"
                            , Html.Attributes.min "1"
                            , value state.thresholds.waitingAgeThresholdDays
                            , onInput SetWaitingThreshold
                            ]
                            []
                        ]
                    , field "somedayAgeThresholdDays"
                        "Someday age threshold (days)"
                        [ input
                            [ class "input"
                            , id "somedayAgeThresholdDays"
                            , type_ "number"
                            , Html.Attributes.min "1"
                            , value state.thresholds.somedayAgeThresholdDays
                            , onInput SetSomedayThreshold
                            ]
                            []
                        ]
                    ]
                , div [ class "actions" ]
                    [ button [ class "btn", type_ "submit", disabled state.busy ] [ text "Save settings" ] ]
                ]
            ]
        ]


viewContextsPanel : State -> Html Msg
viewContextsPanel state =
    section [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text "Contexts" ] ]
        , div [ class "body stack" ]
            [ form [ class "toolbar", onSubmit SubmitNewContext ]
                [ input
                    [ class "input"
                    , type_ "text"
                    , placeholder "@laptop"
                    , value state.newContextLabel
                    , onInput SetNewContextLabel
                    ]
                    []
                , button [ class "btn", type_ "submit", disabled state.busy ] [ text "Add context" ]
                ]
            , case state.banner of
                Just b ->
                    Ui.bannerView b

                Nothing ->
                    Ui.hiddenBannerView
            , div [ class "list" ] (List.indexedMap (viewContextRow state) state.contexts)
            ]
        ]


viewContextRow : State -> Int -> Context -> Html Msg
viewContextRow state index context =
    Html.article [ class "comment" ]
        [ header []
            [ span [ class "who" ] [ text context.label ]
            , span [ class ("pill" ++ hideUnless (context.archivedAt /= Nothing)) ] [ text "archived" ]
            ]
        , div [ class "body stack-tight" ]
            [ div [ class "inline-actions" ]
                [ input
                    [ class "input"
                    , type_ "text"
                    , value context.label
                    , onInput (RenameContext context.id)
                    ]
                    []
                ]
            , div [ class "actions" ]
                [ button
                    [ class "btn ghost"
                    , type_ "button"
                    , disabled (index == 0 || state.busy)
                    , onClick (MoveUp context.id context.sortOrder)
                    ]
                    [ text "Move up" ]
                , button
                    [ class "btn ghost"
                    , type_ "button"
                    , disabled (index == List.length state.contexts - 1 || state.busy)
                    , onClick (MoveDown context.id context.sortOrder)
                    ]
                    [ text "Move down" ]
                , button [ class "btn ghost", type_ "button", disabled state.busy, onClick (SaveRename context.id) ] [ text "Rename" ]
                , button [ class "btn danger", type_ "button", disabled state.busy, onClick (ArchiveContext context.id) ] [ text "Archive" ]
                ]
            ]
        ]


field : String -> String -> List (Html Msg) -> Html Msg
field fieldId labelText controls =
    div [ class "field" ]
        (label [ for fieldId ] [ text labelText ] :: controls)


hideUnless : Bool -> String
hideUnless shown =
    if shown then
        ""

    else
        " hidden"


main : Program () Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.none
        }
