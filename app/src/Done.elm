-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

port module Done exposing (main)

{-| The Done page: the archive of completed tasks.

Same catalog table as the dashboard — `Catalog` owns the row shape, the
project/tag/search filters, the sorters and the row cells — over a different row
source (`GET /api/v1/done`) and without the dashboard's state chips: every row
here is closed, so there is no bucket to pick between. There are no row actions
either, for the same reason; the only interactive thing on a row is the
copy-id button.

What this page adds on top of the shared table is the **window**: the completed
set only grows, so the server returns a slice of it by close date and this page
owns the control that picks the window (`?days=`, 0 = all time). The server also
caps the row count, and `truncated` in the payload is surfaced rather than
swallowed — a shortened list says so.

**Querystring** (`?days=`, `?project=`, `?tag=`, `?q=`, `?sort=`) follows the
dashboard's flags-in/port-out pattern: the host page passes
`window.location.search` in as a flag and wires the outbound `pushQuery` port to
`history.replaceState`. Changing the window refetches; the other three filter
client-side over the rows already loaded.
-}

import Browser
import Catalog exposing (CopyStage(..))
import Dict exposing (Dict)
import Html exposing (Html, button, div, h2, section, span, td, text)
import Html.Attributes exposing (class, disabled, type_)
import Html.Events exposing (onClick)
import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (required)
import Process
import Task
import Ui
import Url



-- MODEL


type alias Payload =
    { days : Int
    , total : Int
    , truncated : Bool
    , tasks : List Catalog.Task
    }


type alias View =
    { days : Int
    , project : Maybe String
    , tag : Maybe String
    , sort : String
    , query : String
    }


type alias State =
    { payload : Payload
    , view : View
    , copyUi : Maybe ( String, CopyStage )
    , reloading : Bool
    , banner : Maybe Ui.Banner
    }


type Model
    = Loading View
    | Failed String
    | Loaded State


type alias Flags =
    { search : String }


init : Flags -> ( Model, Cmd Msg )
init flags =
    let
        v =
            viewFromSearch flags.search
    in
    ( Loading v, fetchDone GotModel v.days )



-- CONSTANTS


{-| The window options, in days; 0 means all time. -}
windows : List Int
windows =
    [ 7, 30, 90, 0 ]


defaultDays : Int
defaultDays =
    30


windowLabel : Int -> String
windowLabel days =
    if days == 0 then
        "All time"

    else
        "Last " ++ String.fromInt days ++ " days"


{-| Sort keys. Completion date leads: on an archive, "when was this closed" is
the question the list is usually read for. -}
sorts : List String
sorts =
    [ "done", "project", "urgency" ]


defaultSort : String
defaultSort =
    "done"


sortLabel : String -> String
sortLabel s =
    case s of
        "done" ->
            "Completed"

        "project" ->
            "Project"

        "urgency" ->
            "Urgency"

        _ ->
            s


sortOptions : List ( String, String )
sortOptions =
    List.map (\s -> ( s, sortLabel s )) sorts


sorterFor : String -> (Catalog.Task -> Catalog.Task -> Order)
sorterFor sort =
    case sort of
        "project" ->
            Catalog.sortByProject

        "urgency" ->
            Catalog.sortByUrgency

        _ ->
            Catalog.sortByDoneDesc



-- PORTS


port pushQuery : String -> Cmd msg


port copyUuid : String -> Cmd msg


{-| Inbound: the uuid that was **actually** written to the clipboard. Gates the
"copied" feedback, so a failed write shows nothing. -}
port copyDone : (String -> msg) -> Sub msg



-- UPDATE


type Msg
    = GotModel (Result Http.Error Payload)
    | Reloaded (Result Http.Error Payload)
    | SetDays String
    | SetProject String
    | SetTag String
    | SetSort String
    | SetQuery String
    | CopyUuid String
    | CopyDone String
    | CopyReset String


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotModel (Ok payload), Loading v ) ->
            ( Loaded
                { payload = payload
                , view = v
                , copyUi = Nothing
                , reloading = False
                , banner = Nothing
                }
            , Cmd.none
            )

        ( GotModel (Err err), Loading _ ) ->
            ( Failed (httpErrorLabel err), Cmd.none )

        ( Reloaded (Ok payload), Loaded state ) ->
            ( Loaded { state | payload = payload, reloading = False }, Cmd.none )

        ( Reloaded (Err err), Loaded state ) ->
            ( Loaded { state | reloading = False, banner = Just (Ui.warn (httpErrorLabel err)) }, Cmd.none )

        ( _, Loaded state ) ->
            updateLoaded msg state

        _ ->
            ( model, Cmd.none )


updateLoaded : Msg -> State -> ( Model, Cmd Msg )
updateLoaded msg state =
    case msg of
        SetDays raw ->
            -- The only control that goes back to the server: the window is what
            -- the server slices on, the other three filter the loaded rows.
            let
                days =
                    String.toInt raw |> Maybe.withDefault defaultDays |> allowedDays
            in
            withView (\v -> { v | days = days })
                { state | reloading = True }
                (fetchDone Reloaded days)

        SetProject raw ->
            withView (\v -> { v | project = nonEmpty raw }) state Cmd.none

        SetTag raw ->
            withView (\v -> { v | tag = nonEmpty raw }) state Cmd.none

        SetSort raw ->
            withView (\v -> { v | sort = raw }) state Cmd.none

        SetQuery raw ->
            withView (\v -> { v | query = raw }) state Cmd.none

        CopyUuid uuid ->
            ( Loaded { state | copyUi = Just ( uuid, Copying ) }, copyUuid uuid )

        CopyDone uuid ->
            -- Guard against a stale success from a superseded row.
            if activeCopyUuid state.copyUi == Just uuid then
                ( Loaded { state | copyUi = Just ( uuid, Copied ) }, resetCopyAfter uuid )

            else
                ( Loaded state, Cmd.none )

        CopyReset uuid ->
            if activeCopyUuid state.copyUi == Just uuid then
                ( Loaded { state | copyUi = Nothing }, Cmd.none )

            else
                ( Loaded state, Cmd.none )

        GotModel _ ->
            ( Loaded state, Cmd.none )

        Reloaded _ ->
            ( Loaded state, Cmd.none )


{-| Apply a view-record patch, push the resulting querystring out, and run
whatever extra command the change needs (a refetch, for the window). -}
withView : (View -> View) -> State -> Cmd Msg -> ( Model, Cmd Msg )
withView f state extra =
    let
        newView =
            f state.view
    in
    ( Loaded { state | view = newView }
    , Cmd.batch [ pushQuery (buildQuery newView), extra ]
    )


activeCopyUuid : Maybe ( String, CopyStage ) -> Maybe String
activeCopyUuid copyUi =
    Maybe.map Tuple.first copyUi


resetCopyAfter : String -> Cmd Msg
resetCopyAfter uuid =
    Process.sleep 1300 |> Task.perform (\_ -> CopyReset uuid)


nonEmpty : String -> Maybe String
nonEmpty raw =
    if raw == "" then
        Nothing

    else
        Just raw


allowedDays : Int -> Int
allowedDays days =
    if List.member days windows then
        days

    else
        defaultDays



-- HTTP


fetchDone : (Result Http.Error Payload -> Msg) -> Int -> Cmd Msg
fetchDone toMsg days =
    Http.get
        { url = "/api/v1/done?days=" ++ String.fromInt days
        , expect = Http.expectJson toMsg payloadDecoder
        }


payloadDecoder : D.Decoder Payload
payloadDecoder =
    D.succeed Payload
        |> required "days" D.int
        |> required "total" D.int
        |> required "truncated" D.bool
        |> required "tasks" (D.list Catalog.taskDecoder)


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



-- QUERYSTRING


viewFromSearch : String -> View
viewFromSearch search =
    let
        params =
            paramsFrom search
    in
    { days =
        Dict.get "days" params
            |> Maybe.andThen String.toInt
            |> Maybe.map allowedDays
            |> Maybe.withDefault defaultDays
    , project = Dict.get "project" params
    , tag = Dict.get "tag" params
    , sort = Dict.get "sort" params |> Maybe.withDefault "" |> oneOfOr sorts defaultSort
    , query = Dict.get "q" params |> Maybe.withDefault ""
    }


oneOfOr : List String -> String -> String -> String
oneOfOr allowed fallback candidate =
    if List.member candidate allowed then
        candidate

    else
        fallback


paramsFrom : String -> Dict String String
paramsFrom search =
    search
        |> stripLeadingQuestionMark
        |> String.split "&"
        |> List.filterMap paramPair
        |> Dict.fromList


stripLeadingQuestionMark : String -> String
stripLeadingQuestionMark s =
    if String.startsWith "?" s then
        String.dropLeft 1 s

    else
        s


paramPair : String -> Maybe ( String, String )
paramPair pair =
    case String.split "=" pair of
        [ k, v ] ->
            Just ( k, Maybe.withDefault v (Url.percentDecode v) )

        _ ->
            Nothing


buildQuery : View -> String
buildQuery v =
    let
        params =
            List.filterMap identity
                [ if v.days /= defaultDays then
                    Just ("days=" ++ String.fromInt v.days)

                  else
                    Nothing
                , v.project |> Maybe.map (\p -> "project=" ++ Url.percentEncode p)
                , v.tag |> Maybe.map (\t -> "tag=" ++ Url.percentEncode t)
                , if String.trim v.query /= "" then
                    Just ("q=" ++ Url.percentEncode v.query)

                  else
                    Nothing
                , if v.sort /= defaultSort then
                    Just ("sort=" ++ v.sort)

                  else
                    Nothing
                ]
    in
    if List.isEmpty params then
        ""

    else
        "?" ++ String.join "&" params



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loading _ ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]

        Failed message ->
            Ui.bannerView (Ui.warn message)

        Loaded state ->
            let
                opts =
                    Catalog.projectOptions state.payload.tasks

                tags =
                    Catalog.tagOptions state.payload.tasks

                rows =
                    state.payload.tasks
                        |> Catalog.applyFilters state.view opts tags
                        |> List.sortWith (sorterFor state.view.sort)
            in
            div [ class "stack" ]
                [ case state.banner of
                    Just b ->
                        Ui.bannerView b

                    Nothing ->
                        Ui.hiddenBannerView
                , section []
                    [ h2 []
                        [ text "Completed "
                        , span [ class "count" ] [ text (String.fromInt (List.length rows)) ]
                        ]
                    , div [ class "flex flex-wrap items-end justify-between gap-4 mb-5 border-b border-rule" ]
                        [ windowBar { days = state.view.days, reloading = state.reloading }
                        , div [ class "flex flex-wrap items-center gap-4 pb-2" ]
                            [ Catalog.searchControl SetQuery state.view.query
                            , Catalog.projectControl SetProject state.view.project opts
                            , Catalog.tagControl SetTag state.view.tag tags
                            , Catalog.sortControl SetSort sortOptions state.view.sort
                            ]
                        ]
                    , truncationNote state.payload
                    , body state opts tags rows
                    ]
                ]


{-| What the window chips read: the selected window, and whether a refetch is
still in flight. -}
type alias WindowUi =
    { days : Int, reloading : Bool }


{-| The window chips. Visually the dashboard's chip bar, but they pick the slice
of history the server returns rather than a GTD bucket. -}
windowBar : WindowUi -> Html Msg
windowBar v =
    div [ class "flex gap-1" ] (List.map (windowChip v) windows)


windowChip : WindowUi -> Int -> Html Msg
windowChip v days =
    button
        [ class
            ("tab-btn"
                ++ (if days == v.days then
                        " active"

                    else
                        ""
                   )
            )
        , type_ "button"
        -- Barred mid-refetch: a second window click before the first lands
        -- would race two responses into the same list.
        , disabled v.reloading
        , onClick (SetDays (String.fromInt days))
        ]
        [ text (windowLabel days) ]


{-| The server caps how many rows it returns. Say so when the cap bit, so a
shortened list is never read as the whole window. -}
truncationNote : Payload -> Html Msg
truncationNote payload =
    if payload.truncated then
        div [ class "text-fg-2 text-caption mb-2" ]
            [ text
                ("Showing the "
                    ++ String.fromInt (List.length payload.tasks)
                    ++ " most recently completed of "
                    ++ String.fromInt payload.total
                    ++ " in this window — narrow the window or filter to see the rest."
                )
            ]

    else
        text ""


body : State -> Catalog.ProjectOpts -> List String -> List Catalog.Task -> Html Msg
body state opts tags rows =
    if List.isEmpty rows then
        div [ class "tab-empty" ] [ text (emptyMessage state opts tags) ]

    else
        Html.table [ class "task-table" ] [ Catalog.keyedRows (taskRow state) rows ]


emptyMessage : State -> Catalog.ProjectOpts -> List String -> String
emptyMessage state opts tags =
    let
        filters =
            Catalog.filterLabel state.view opts tags
    in
    "Nothing completed in this window"
        ++ (if filters == "" then
                "."

            else
                " " ++ filters ++ "."
           )


{-| A closed row: the copy-id button, the description with its notes, pills and
annotations, and the "done <when>" meta. No action cells — a completed task has
nothing to do from here. -}
taskRow : State -> Catalog.Task -> Html Msg
taskRow state t =
    let
        copyStage =
            case state.copyUi of
                Just ( uuid, stage ) ->
                    if uuid == t.uuid then
                        Just stage

                    else
                        Nothing

                Nothing ->
                    Nothing
    in
    Html.tr [ class t.cardClass ]
        [ td [ class "c-copyid" ] [ Catalog.copyIdButton CopyUuid copyStage t ]
        , td [ class "c-desc" ]
            [ div [ class "desc-line" ] [ span [ class "desc font-semibold" ] [ text t.desc ] ]
            , Catalog.flowCrumb t
            , Catalog.notesView t.notes
            , Catalog.pillsRow t.pills
            , Catalog.annotationsView t.annotations
            ]
        , td [ class "c-meta" ] [ Catalog.rawHtml (String.join " · " t.metaBits) ]
        ]



-- MAIN


main : Program Flags Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , view = view
        , subscriptions = \_ -> copyDone CopyDone
        }
