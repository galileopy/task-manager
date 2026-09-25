-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module BucketPage exposing (Model, Msg, Options, program)

{-| The program factory behind the four single-bucket pages — Someday, Tickler,
Waiting and Reference. Each is the same shell: read one bucket of the dashboard view model
and render it as a `CatalogTable`, with its own empty message and row options.

There is no per-bucket endpoint, on purpose. `GET /api/v1/dashboard` already
returns every bucket in the decorated row shape the table needs, and this is a
single-user local app — one request that carries the lists it doesn't show is
cheaper than four endpoints to keep in step with the dashboard's decoration.

`TaskList.program` used to fill this role over the record endpoints
(`/api/v1/tasks/someday` etc.) and the card layout; those endpoints remain as the
data/MCP-parity API, and are simply not what these pages read any more.

-}

import Api
import Browser
import Catalog
import CatalogTable
import Dict exposing (Dict)
import Html exposing (Html, div, section, text)
import Html.Attributes exposing (class)
import Http
import Json.Decode as D
import Ui


type alias Options =
    { bucket : String
    , emptyMessage : String
    , rowOpts : CatalogTable.RowOpts
    }


type alias State =
    { rows : List Catalog.Task
    , filters : CatalogTable.Filters
    , table : CatalogTable.Model
    }


type Model
    = Loading Options
    | Failed Options String
    | Loaded Options State


type Msg
    = GotRows (Result Http.Error (Dict String (List Catalog.Task)))
    | SetProject String
    | SetTag String
    | SetSort String
    | SetQuery String
    | ResetFilters
    | TableMsg CatalogTable.Msg


program : Options -> Program () Model Msg
program options =
    Browser.element
        { init = \_ -> ( Loading options, fetch )
        , update = update
        , view = view
        , subscriptions = \_ -> Sub.map TableMsg CatalogTable.subscriptions
        }


{-| Only the `states` map is decoded: the counts, the date line and the
in-progress list are the dashboard's own furniture. -}
fetch : Cmd Msg
fetch =
    Http.get
        { url = "/api/v1/dashboard"
        , expect =
            Http.expectJson GotRows
                (D.field "states" (D.dict (D.list Catalog.taskDecoder)))
        }


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotRows (Ok states), _ ) ->
            ( Loaded (optionsOf model) (reloadedState model (bucketRows (optionsOf model) states)), Cmd.none )

        ( GotRows (Err err), Loading options ) ->
            ( Failed options (Api.httpErrorLabel err), Cmd.none )

        ( GotRows (Err err), Loaded options state ) ->
            ( Loaded options (withBanner state (Api.httpErrorLabel err)), Cmd.none )

        ( _, Loaded options state ) ->
            updateLoaded options msg state

        _ ->
            ( model, Cmd.none )


optionsOf : Model -> Options
optionsOf model =
    case model of
        Loading options ->
            options

        Failed options _ ->
            options

        Loaded options _ ->
            options


bucketRows : Options -> Dict String (List Catalog.Task) -> List Catalog.Task
bucketRows options states =
    Dict.get options.bucket states |> Maybe.withDefault []


{-| A refetch keeps the filters the user set and settles the table's row UI; a
first load starts both at rest. -}
reloadedState : Model -> List Catalog.Task -> State
reloadedState model rows =
    case model of
        Loaded _ state ->
            { state | rows = rows, table = CatalogTable.settle state.table }

        _ ->
            { rows = rows, filters = CatalogTable.defaultFilters, table = CatalogTable.init }


withBanner : State -> String -> State
withBanner state message =
    let
        t =
            state.table
    in
    { state | table = { t | busyId = Nothing, banner = Just (Ui.warn message) } }


updateLoaded : Options -> Msg -> State -> ( Model, Cmd Msg )
updateLoaded options msg state =
    let
        mapFilters f =
            ( Loaded options { state | filters = f state.filters }, Cmd.none )
    in
    case msg of
        SetProject raw ->
            mapFilters (\f -> { f | project = nonEmpty raw })

        SetTag raw ->
            mapFilters (\f -> { f | tag = nonEmpty raw })

        SetSort raw ->
            mapFilters (\f -> { f | sort = raw })

        SetQuery raw ->
            mapFilters (\f -> { f | query = raw })

        ResetFilters ->
            mapFilters (\_ -> CatalogTable.defaultFilters)

        TableMsg sub ->
            let
                ( table, cmd, out ) =
                    CatalogTable.update sub state.table
            in
            ( Loaded options { state | table = table }
            , Cmd.batch
                [ Cmd.map TableMsg cmd
                , if out == CatalogTable.Reload then
                    fetch

                  else
                    Cmd.none
                ]
            )

        GotRows _ ->
            ( Loaded options state, Cmd.none )


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw


view : Model -> Html Msg
view model =
    case model of
        Loading options ->
            Ui.emptyState True options.emptyMessage

        Failed _ message ->
            Ui.bannerView (Ui.warn message)

        Loaded options state ->
            let
                opts =
                    Catalog.projectOptions state.rows

                tags =
                    Catalog.tagOptions state.rows

                rows =
                    CatalogTable.selectRows state.filters opts tags state.rows
            in
            div [ class "stack" ]
                [ case state.table.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        Ui.hiddenBannerView
                , section []
                    [ div [ class "flex flex-wrap items-end justify-end gap-4 mb-5 border-b border-rule" ]
                        [ CatalogTable.filterControls filterMsgs state.filters opts tags ]
                    , if List.isEmpty rows then
                        div [ class "tab-empty" ] [ text (emptyText options state.filters opts tags) ]

                      else
                        Html.map TableMsg
                            (CatalogTable.tableView
                                { rowOpts = options.rowOpts, extraMenuItems = CatalogTable.noExtras }
                                state.table
                                rows
                            )
                    ]
                ]


{-| The page's own empty message when nothing is filtered out, and a
filter-aware sentence when the emptiness is the filters' doing. -}
emptyText : Options -> CatalogTable.Filters -> Catalog.ProjectOpts -> List String -> String
emptyText options filters opts tags =
    case Catalog.filterLabel filters opts tags of
        "" ->
            options.emptyMessage

        label ->
            "Nothing here " ++ label ++ "."


filterMsgs : CatalogTable.FilterMsgs Msg
filterMsgs =
    { setQuery = SetQuery
    , setProject = SetProject
    , setTag = SetTag
    , setSort = SetSort
    , reset = ResetFilters
    }
