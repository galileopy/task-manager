-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Capture exposing (main)

{-| Elm spike: port of app/views/capture.js.

The quick-capture form: one text input, POST `/api/v1/tasks` with just a
`title`, then clear+refocus the input, show a success banner, refresh the
inbox count, and auto-hide the banner after ~2.2s. This is the simplest of
the E3 pages — no task list, no catalog table involvement (form-centric, per
the phase note).

**POST is implemented but never exercised** — per the phase's ground rule,
this spike never submits write actions against the live API.

Adaptation: the JS auto-hides the banner via `window.setTimeout`; here that
becomes `Process.sleep` + `Task.perform`, since Elm has no bare setTimeout.
-}

import Api
import Browser
import Html exposing (Html, button, div, form, header, input, p, section, span, text)
import Html.Attributes exposing (autocomplete, class, disabled, placeholder, type_, value)
import Html.Events exposing (onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Encode as E
import Process
import Task
import Ui



-- MODEL


type alias Model =
    { title : String
    , inboxCount : Maybe Int
    , banner : Maybe Ui.Banner
    , busy : Bool
    , bannerToken : Int
    }


init : () -> ( Model, Cmd Msg )
init _ =
    ( { title = "", inboxCount = Nothing, banner = Nothing, busy = False, bannerToken = 0 }
    , fetchInboxCount
    )



-- UPDATE


type Msg
    = SetTitle String
    | Submit
    | Captured (Result Http.Error ())
    | GotInboxCount (Result Http.Error Int)
    | HideBanner Int


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case msg of
        SetTitle v ->
            ( { model | title = v }, Cmd.none )

        Submit ->
            case String.trim model.title of
                "" ->
                    ( { model | banner = Just (Ui.warn "Enter a task title before capturing.") }, Cmd.none )

                trimmed ->
                    ( { model | busy = True }, captureTask trimmed )

        Captured (Ok ()) ->
            let
                token =
                    model.bannerToken + 1
            in
            ( { model
                | title = ""
                , busy = False
                , banner = Just (Ui.success "captured")
                , bannerToken = token
              }
            , Cmd.batch
                [ fetchInboxCount
                , Task.perform (\_ -> HideBanner token) (Process.sleep 2200)
                ]
            )

        Captured (Err err) ->
            ( { model | busy = False, banner = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        GotInboxCount (Ok count) ->
            ( { model | inboxCount = Just count }, Cmd.none )

        GotInboxCount (Err _) ->
            ( model, Cmd.none )

        HideBanner token ->
            if token == model.bannerToken then
                ( { model | banner = Nothing }, Cmd.none )

            else
                ( model, Cmd.none )



-- HTTP


captureTask : String -> Cmd Msg
captureTask title =
    Http.post
        { url = "/api/v1/tasks"
        , body = Http.jsonBody (E.object [ ( "title", E.string title ) ])
        , expect = Http.expectWhatever Captured
        }


fetchInboxCount : Cmd Msg
fetchInboxCount =
    Api.getTasks GotInboxCount (D.field "count" D.int) "/api/v1/tasks/inbox"



-- VIEW


view : Model -> Html Msg
view model =
    section [ class "panel capture-card" ]
        [ header []
            [ span [ class "who" ] [ text "Mind like water" ]
            , span [ class "inline-block bg-accent text-on-accent text-tiny font-bold py-[2px] px-3 rounded-4" ]
                [ text (String.fromInt (Maybe.withDefault 0 model.inboxCount)) ]
            ]
        , div [ class "body stack" ]
            [ form [ class "stack-tight", onSubmit Submit ]
                [ input
                    [ class "input text-h2 p-5 rounded-2"
                    , type_ "text"
                    , placeholder "What has your attention?"
                    , autocomplete False
                    , value model.title
                    , onInput SetTitle
                    , disabled model.busy
                    ]
                    []
                , div [ class "inline-actions" ]
                    [ button [ class "btn", type_ "submit", disabled model.busy ] [ text "Capture" ]
                    , span [ class "text-fg-2 ml-auto" ]
                        [ text "Inbox waiting: "
                        , Html.strong [] [ text (String.fromInt (Maybe.withDefault 0 model.inboxCount)) ]
                        ]
                    ]
                ]
            , case model.banner of
                Just b ->
                    Ui.bannerView b

                Nothing ->
                    Ui.hiddenBannerView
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
