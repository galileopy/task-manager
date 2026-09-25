-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Card exposing (main)

{-| The Card page: one reference card and the chain of tasks that point at it.

The card's title, project and annotations sit on top — the annotations are its
links, paths and resume commands, so each one reads as its own paragraph — then
the chain's progress ("12 / 35 done") and the child tasks as the shared
`CatalogTable`.

Rows come from `GET /api/v1/card/:id`, already decorated and already in chain
order (`[n/N]` prefix first, then creation). So the table is handed them as they
arrive: no filter toolbar and no client sort, either of which would re-order the
chain out from under its own numbering. A completed child stays on the chain as
done — it is the progress line's numerator.

Adaptation (mirrors ProjectDetail's `?project=`): `?id=<uuid>` is read from the
querystring and passed in as a flag by the host page.
-}

import Api
import Browser
import Catalog
import CatalogTable
import Html exposing (Html, div, h1, header, p, section, span, text)
import Html.Attributes exposing (class)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Ui



-- MODEL


type alias Progress =
    { done : Int, total : Int }


type alias Payload =
    { card : Catalog.Task
    , progress : Progress
    , tasks : List Catalog.Task
    }


type alias State =
    { cardId : String
    , payload : Payload
    , table : CatalogTable.Model
    }


type Model
    = MissingCardId
    | Loading String
    | Failed String
    | Loaded State


type alias Flags =
    { search : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    case cardIdFrom flags.search of
        Just cardId ->
            ( Loading cardId, fetch cardId )

        Nothing ->
            ( MissingCardId, Cmd.none )


{-| Parse `?id=<uuid>` out of the raw querystring flag. -}
cardIdFrom : String -> Maybe String
cardIdFrom search =
    search
        |> String.dropLeft 1
        |> String.split "&"
        |> List.filterMap
            (\pair ->
                case String.split "=" pair of
                    [ "id", value ] ->
                        Just value

                    _ ->
                        Nothing
            )
        |> List.head



-- UPDATE


type Msg
    = GotCard (Result Http.Error Payload)
    | TableMsg CatalogTable.Msg


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotCard (Ok payload), Loading cardId ) ->
            ( Loaded { cardId = cardId, payload = payload, table = CatalogTable.init }, Cmd.none )

        ( GotCard (Err err), Loading _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( GotCard (Ok payload), Loaded state ) ->
            ( Loaded { state | payload = payload, table = CatalogTable.settle state.table }, Cmd.none )

        ( GotCard (Err err), Loaded state ) ->
            ( Loaded { state | table = withBanner state.table (Api.httpErrorLabel err) }, Cmd.none )

        ( TableMsg sub, Loaded state ) ->
            let
                ( table, cmd, out ) =
                    CatalogTable.update sub state.table
            in
            ( Loaded { state | table = table }
            , Cmd.batch
                [ Cmd.map TableMsg cmd
                , if out == CatalogTable.Reload then
                    fetch state.cardId

                  else
                    Cmd.none
                ]
            )

        _ ->
            ( model, Cmd.none )


withBanner : CatalogTable.Model -> String -> CatalogTable.Model
withBanner table message =
    { table | busyId = Nothing, banner = Just (Ui.warn message) }



-- HTTP


fetch : String -> Cmd Msg
fetch cardId =
    Api.getTasks GotCard payloadDecoder ("/api/v1/card/" ++ cardId)


payloadDecoder : D.Decoder Payload
payloadDecoder =
    D.succeed Payload
        |> required "card" Catalog.taskDecoder
        |> required "progress" progressDecoder
        |> required "tasks" (D.list Catalog.taskDecoder)


progressDecoder : D.Decoder Progress
progressDecoder =
    D.map2 Progress
        (D.field "done" D.int)
        (D.field "total" D.int)



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        MissingCardId ->
            Ui.bannerView (Ui.warn "Missing card id.")

        Loading _ ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            div [ class "stack" ]
                [ h1 [ class "js-card-title" ] [ text state.payload.card.desc ]
                , viewCardPanel state.payload.card
                , case state.table.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        Ui.hiddenBannerView
                , viewChainPanel state
                ]


viewCardPanel : Catalog.Task -> Html Msg
viewCardPanel card =
    section [ class "panel" ]
        [ header [] [ span [ class "who" ] [ text (Maybe.withDefault Catalog.noProjectLabel card.project) ] ]
        , div [ class "body stack-tight js-card-annotations" ]
            (if List.isEmpty card.annotations then
                [ p [ class "text-fg-2" ] [ text "This card has no annotations yet." ] ]

             else
                -- Server-rendered fragments (mdInline): a URL is already a link.
                List.map (\a -> p [ class "body-note" ] [ Catalog.rawHtml a ]) card.annotations
            )
        ]


viewChainPanel : State -> Html Msg
viewChainPanel state =
    section [ class "panel" ]
        [ header []
            [ span [ class "who" ] [ text "Tasks" ]
            , span [ class "js-card-progress text-fg-2" ] [ text (progressLabel state.payload.progress) ]
            ]
        , div [ class "body" ]
            [ if List.isEmpty state.payload.tasks then
                div [ class "tab-empty" ] [ text "No tasks point at this card yet." ]

              else
                Html.map TableMsg
                    (CatalogTable.tableView
                        { rowOpts = CatalogTable.defaultRowOpts, extraMenuItems = CatalogTable.noExtras }
                        state.table
                        state.payload.tasks
                    )
            ]
        ]


progressLabel : Progress -> String
progressLabel { done, total } =
    String.fromInt done ++ " / " ++ String.fromInt total ++ " done"


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.map TableMsg CatalogTable.subscriptions
        }
