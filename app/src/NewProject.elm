-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module NewProject exposing (main)

{-| The new-project page: name it (optionally inside a parent, which files it as
`parent.name`), say what done looks like, give it a first next action, pick its
status and review cadence, and create it with `POST /api/v1/projects`. A preview
beside the form shows the row it will make on the Projects page.

The name is checked as it is typed against the live and archived projects
(`GET /api/v1/projects`, `GET /api/v1/projects/archived`) and against the
characters a project name may hold; the server checks both again. A first next
action is filed as a `+next` task in the project, so it does not start stuck.

Once created, the form gives way to a confirmation with the ways on: open the
project, create another, or go back to the list.

Opened as `?project=<id>`, the same form edits that project instead
(`GET /api/v1/projects/:id`): its name splits back into parent and leaf, every
status is on offer, and "Save changes" sends `PATCH /api/v1/projects/:id` with
only the fields that changed — a changed name renames the project, its tasks and
subprojects with it. The first-next-action field is gone, since a project's
actions are managed on its own page. Edit mode also archives the project (two
steps, then off to the Projects page's Archived filter) or, when it is already
archived, restores it.
-}

import Api
import Browser
import Browser.Navigation as Nav
import Html exposing (Html, a, aside, button, div, form, h2, input, label, nav, option, p, section, select, span, text, textarea)
import Html.Attributes exposing (attribute, class, classList, disabled, for, href, id, placeholder, selected, type_, value)
import Html.Events exposing (onClick, onInput, onSubmit)
import Http
import Json.Decode as D
import Json.Encode as E
import ProjectTable
import Ui
import Url



-- MODEL


type alias Flags =
    { search : String }


type alias Draft =
    { name : String
    , parent : String
    , outcome : String
    , next : String
    , status : String
    , cadence : Int
    }


type alias Created =
    { id : String, hasNext : Bool }


{-| The project being edited, as the server holds it: the draft the form
started from (to tell what changed) and its current next action, for the
preview. -}
type alias Original =
    { id : String, draft : Draft, nextAction : Maybe String }


type Mode
    = Create
    | Edit Original


type Finished
    = WasCreated Created
    | WasSaved String


type alias State =
    { live : List String
    , archived : List String
    , mode : Mode
    , draft : Draft
    , finished : Maybe Finished
    , notice : Maybe Ui.Banner
    , busy : Bool
    , confirmArchive : Bool
    }


type Model
    = Loading (Maybe String)
    | LoadingProject String (List String)
    | Failed String
    | Loaded State


emptyDraft : Draft
emptyDraft =
    { name = "", parent = "", outcome = "", next = "", status = "active", cadence = 7 }


init : Flags -> ( Model, Cmd Msg )
init flags =
    ( Loading (projectFrom flags.search), Api.getTasks GotLive (D.list (D.field "id" D.string)) projectsUrl )


{-| Parse `?project=<id>` out of the raw querystring flag. -}
projectFrom : String -> Maybe String
projectFrom search =
    search
        |> String.dropLeft 1
        |> String.split "&"
        |> List.filterMap
            (\pair ->
                case String.split "=" pair of
                    [ "project", raw ] ->
                        Url.percentDecode raw

                    _ ->
                        Nothing
            )
        |> List.filter ((/=) "")
        |> List.head


initialState : List String -> Mode -> State
initialState live mode =
    { live = live
    , archived = []
    , mode = mode
    , draft =
        case mode of
            Create ->
                emptyDraft

            Edit original ->
                original.draft
    , finished = Nothing
    , notice = Nothing
    , busy = False
    , confirmArchive = False
    }



-- UPDATE


type Msg
    = GotLive (Result Http.Error (List String))
    | GotProject (Result Http.Error Original)
    | GotArchived (Result Http.Error (List String))
    | SetName String
    | SetParent String
    | SetOutcome String
    | SetNext String
    | SetStatus String
    | SetCadence Int
    | SetCadenceText String
    | Submit
    | GotCreated (Result Http.Error Created)
    | GotSaved (Result Http.Error String)
    | CreateAnother
    | AskArchive
    | CancelArchive
    | ConfirmArchive
    | GotArchiveWrite (Result Http.Error ())
    | Restore
    | GotRestored (Result Http.Error ())


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model ) of
        ( GotLive (Ok live), Loading Nothing ) ->
            ( Loaded (initialState live Create), fetchArchived )

        ( GotLive (Ok live), Loading (Just projectId) ) ->
            ( LoadingProject projectId live, fetchProject projectId )

        ( GotLive (Err err), _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( GotProject (Ok original), LoadingProject _ live ) ->
            ( Loaded (initialState live (Edit original)), fetchArchived )

        ( GotProject (Err err), _ ) ->
            ( Failed (Api.httpErrorLabel err), Cmd.none )

        ( _, Loaded state ) ->
            updateLoaded msg state |> Tuple.mapFirst Loaded

        _ ->
            ( model, Cmd.none )


updateLoaded : Msg -> State -> ( State, Cmd Msg )
updateLoaded msg state =
    let
        edit f =
            ( { state | draft = f state.draft, notice = Nothing }, Cmd.none )
    in
    case msg of
        GotArchived (Ok archived) ->
            ( { state | archived = archived }, Cmd.none )

        GotArchived (Err err) ->
            ( { state | notice = Just (Ui.warn (Api.httpErrorLabel err)) }, Cmd.none )

        SetName v ->
            edit (\d -> { d | name = v })

        SetParent v ->
            edit (\d -> { d | parent = v })

        SetOutcome v ->
            edit (\d -> { d | outcome = v })

        SetNext v ->
            edit (\d -> { d | next = v })

        SetStatus v ->
            edit (\d -> { d | status = v })

        SetCadence days ->
            edit (\d -> { d | cadence = days })

        SetCadenceText raw ->
            case String.toInt raw of
                Just days ->
                    if days >= 1 then
                        edit (\d -> { d | cadence = days })

                    else
                        ( state, Cmd.none )

                Nothing ->
                    ( state, Cmd.none )

        Submit ->
            case submitCmd state of
                Just cmd ->
                    ( { state | busy = True, notice = Nothing }, cmd )

                Nothing ->
                    ( state, Cmd.none )

        GotCreated (Ok created) ->
            ( { state | busy = False, finished = Just (WasCreated created), live = created.id :: state.live }, Cmd.none )

        GotCreated (Err err) ->
            ( { state | busy = False, notice = Just (Ui.warn (writeErrorLabel (fullName state.draft) err)) }, Cmd.none )

        GotSaved (Ok savedId) ->
            ( { state | busy = False, finished = Just (WasSaved savedId) }, Cmd.none )

        GotSaved (Err err) ->
            ( { state | busy = False, notice = Just (Ui.warn (writeErrorLabel (fullName state.draft) err)) }, Cmd.none )

        CreateAnother ->
            ( { state | finished = Nothing, draft = emptyDraft }, Cmd.none )

        AskArchive ->
            ( { state | confirmArchive = True, notice = Nothing }, Cmd.none )

        CancelArchive ->
            ( { state | confirmArchive = False }, Cmd.none )

        ConfirmArchive ->
            withOriginal state (\o -> ( { state | busy = True, confirmArchive = False }, archiveWrite GotArchiveWrite o.id "archive" ))

        GotArchiveWrite (Ok ()) ->
            ( state, Nav.load "/projects.html?status=archived" )

        GotArchiveWrite (Err err) ->
            withOriginal state (\o -> ( { state | busy = False, notice = Just (Ui.warn (archiveErrorLabel "archive" o.id err)) }, Cmd.none ))

        Restore ->
            withOriginal state (\o -> ( { state | busy = True, notice = Nothing }, archiveWrite GotRestored o.id "restore" ))

        GotRestored (Ok ()) ->
            withOriginal state
                (\o ->
                    ( { state
                        | busy = False
                        , archived = List.filter ((/=) o.id) state.archived
                        , notice = Just (Ui.success ("Restored " ++ o.id ++ ". It is back on the Projects page."))
                      }
                    , Cmd.none
                    )
                )

        GotRestored (Err err) ->
            withOriginal state (\o -> ( { state | busy = False, notice = Just (Ui.warn (archiveErrorLabel "restore" o.id err)) }, Cmd.none ))

        _ ->
            ( state, Cmd.none )


withOriginal : State -> (Original -> ( State, Cmd Msg )) -> ( State, Cmd Msg )
withOriginal state f =
    case state.mode of
        Edit original ->
            f original

        Create ->
            ( state, Cmd.none )


{-| The write the primary button sends, if the form is in a state to send one:
a create, or an edit that changes something. -}
submitCmd : State -> Maybe (Cmd Msg)
submitCmd state =
    case ( nameCheck state, state.mode ) of
        ( Filed full, Create ) ->
            Just (createProject full state.draft)

        ( Filed full, Edit original ) ->
            case changes original full state.draft of
                [] ->
                    Nothing

                fields ->
                    Just (saveProject original.id fields)

        _ ->
            Nothing


writeErrorLabel : String -> Http.Error -> String
writeErrorLabel name err =
    case err of
        Http.BadStatus 409 ->
            name ++ " already exists."

        Http.BadStatus 400 ->
            "The server refused this project. Check its name."

        _ ->
            Api.httpErrorLabel err


archiveErrorLabel : String -> String -> Http.Error -> String
archiveErrorLabel verb projectId err =
    case err of
        Http.BadStatus 404 ->
            "There is no project " ++ projectId ++ " to " ++ verb ++ "."

        _ ->
            Api.httpErrorLabel err



-- NAME


fullName : Draft -> String
fullName draft =
    case String.join "-" (String.words draft.name) of
        "" ->
            ""

        slug ->
            if draft.parent == "" then
                slug

            else
                draft.parent ++ "." ++ slug


{-| The inverse of `fullName`: a stored name split at its last dot into the
parent it is filed inside and its own leaf name. -}
splitName : String -> ( String, String )
splitName full =
    case List.reverse (String.split "." full) of
        leaf :: ((_ :: _) as parentSegments) ->
            ( String.join "." (List.reverse parentSegments), leaf )

        _ ->
            ( "", full )


type NameCheck
    = Unnamed
    | Taken String
    | BadCharacters
    | Filed String


nameCheck : State -> NameCheck
nameCheck state =
    let
        full =
            fullName state.draft

        lower =
            String.toLower full

        others =
            List.filter (not << isSelf state.mode) (state.live ++ state.archived)
    in
    if full == "" then
        Unnamed

    else if List.any (\n -> String.toLower n == lower) others then
        Taken full

    else if not (validName full) then
        BadCharacters

    else
        Filed full


{-| The edited project's own name is not a clash with itself. -}
isSelf : Mode -> String -> Bool
isSelf mode name =
    case mode of
        Edit original ->
            String.toLower name == String.toLower original.id

        Create ->
            False


{-| Mirrors the server's name rule, which checks it again. -}
validName : String -> Bool
validName name =
    String.split "." name
        |> List.all (\segment -> segment /= "" && String.all (\c -> Char.isAlphaNum c || c == '_' || c == '-') segment)


{-| The projects the name can be filed inside. An edited project cannot move
inside itself or one of its own subprojects, and the parent it already has is
on offer even when that parent has no row of its own. -}
parentOptions : State -> List String
parentOptions state =
    let
        withinSelf name =
            case state.mode of
                Edit original ->
                    name == original.id || String.startsWith (original.id ++ ".") name

                Create ->
                    False

        offered =
            List.filter (not << withinSelf) state.live
    in
    List.sort
        (if state.draft.parent == "" || List.member state.draft.parent offered then
            offered

         else
            state.draft.parent :: offered
        )


{-| The PATCH body an edit sends: only the fields that differ from what the
server holds. A cleared outcome is sent as null. -}
changes : Original -> String -> Draft -> List ( String, E.Value )
changes original full draft =
    let
        was =
            original.draft

        outcome =
            String.trim draft.outcome
    in
    List.concat
        [ when (full /= original.id) ( "name", E.string full )
        , when (outcome /= String.trim was.outcome)
            ( "outcome"
            , if outcome == "" then
                E.null

              else
                E.string outcome
            )
        , when (draft.status /= was.status) ( "status", E.string draft.status )
        , when (draft.cadence /= was.cadence) ( "reviewCadenceDays", E.int draft.cadence )
        ]


when : Bool -> a -> List a
when keep x =
    if keep then
        [ x ]

    else
        []



-- HTTP


projectsUrl : String
projectsUrl =
    "/api/v1/projects"


{-| A project id may carry dots and anything else a name can, so it is encoded
as one path segment. -}
projectUrl : String -> String
projectUrl projectId =
    projectsUrl ++ "/" ++ Url.percentEncode projectId


fetchArchived : Cmd Msg
fetchArchived =
    Api.getTasks GotArchived (D.list (D.field "project" D.string)) (projectsUrl ++ "/archived")


fetchProject : String -> Cmd Msg
fetchProject projectId =
    Api.getTasks GotProject originalDecoder (projectUrl projectId)


createProject : String -> Draft -> Cmd Msg
createProject full draft =
    Http.post
        { url = projectsUrl
        , body =
            Http.jsonBody
                (E.object
                    ([ ( "name", E.string full )
                     , ( "status", E.string draft.status )
                     , ( "reviewCadenceDays", E.int draft.cadence )
                     ]
                        ++ optionalString "outcome" draft.outcome
                        ++ optionalString "nextAction" draft.next
                    )
                )
        , expect = Http.expectJson GotCreated createdDecoder
        }


saveProject : String -> List ( String, E.Value ) -> Cmd Msg
saveProject projectId fields =
    Http.request
        { method = "PATCH"
        , headers = []
        , url = projectUrl projectId
        , body = Http.jsonBody (E.object fields)
        , expect = Http.expectJson GotSaved (D.field "id" D.string)
        , timeout = Nothing
        , tracker = Nothing
        }


archiveWrite : (Result Http.Error () -> Msg) -> String -> String -> Cmd Msg
archiveWrite toMsg projectId action =
    Http.post
        { url = projectUrl projectId ++ "/" ++ action
        , body = Http.emptyBody
        , expect = Http.expectWhatever toMsg
        }


optionalString : String -> String -> List ( String, E.Value )
optionalString key raw =
    case String.trim raw of
        "" ->
            []

        v ->
            [ ( key, E.string v ) ]


createdDecoder : D.Decoder Created
createdDecoder =
    D.map2 Created
        (D.field "id" D.string)
        (D.field "nextAction" (D.nullable D.value) |> D.map ((/=) Nothing))


originalDecoder : D.Decoder Original
originalDecoder =
    D.map5
        (\projectId outcome status cadence nextAction ->
            let
                ( parent, leaf ) =
                    splitName projectId
            in
            { id = projectId
            , draft = { name = leaf, parent = parent, outcome = Maybe.withDefault "" outcome, next = "", status = status, cadence = cadence }
            , nextAction = nextAction
            }
        )
        (D.field "id" D.string)
        (D.field "outcome" (D.nullable D.string))
        (D.field "status" D.string)
        (D.field "reviewCadenceDays" D.int)
        (D.field "nextAction" (D.nullable (D.field "title" D.string)))



-- VIEW


view : Model -> Html Msg
view model =
    case model of
        Loaded state ->
            div [ class "stack" ]
                [ nav [ class "breadcrumb", attribute "aria-label" "Breadcrumb" ]
                    [ a [ href "/projects.html" ] [ text "Projects" ]
                    , span [ attribute "aria-hidden" "true" ] [ text "/" ]
                    , span [ attribute "aria-current" "page" ] [ text (pageTitle state.mode) ]
                    ]
                , case state.finished of
                    Just (WasCreated created) ->
                        createdView created

                    Just (WasSaved savedId) ->
                        savedView savedId

                    Nothing ->
                        formView state
                ]

        Failed message ->
            div [ class "banner warn" ] [ text message ]

        _ ->
            div [ class "toolbar" ] [ Html.strong [] [ text "Loading…" ] ]


pageTitle : Mode -> String
pageTitle mode =
    case mode of
        Create ->
            "New project"

        Edit _ ->
            "Edit project"


formView : State -> Html Msg
formView state =
    let
        draft =
            state.draft

        check =
            nameCheck state

        canSubmit =
            not state.busy && submitCmd state /= Nothing
    in
    form [ class "new-project", onSubmit Submit, attribute "aria-label" (pageTitle state.mode) ]
        [ div [ class "new-project-fields" ]
            [ div [ class "field" ]
                [ label [ for "np-name", class "eyebrow" ] [ text "Project name" ]
                , input
                    [ id "np-name"
                    , class "title-input"
                    , classList [ ( "is-warn", isWarn check ), ( "is-ok", isFiled check ) ]
                    , value draft.name
                    , onInput SetName
                    , placeholder "Name it"
                    , attribute "autocomplete" "off"
                    ]
                    []
                , div [ class "flex flex-wrap items-center gap-3 min-w-0" ]
                    [ label [ class "inline-flex items-center gap-2 text-caption text-fg-2 min-w-0" ]
                        [ text "Inside"
                        , select [ class "input pill-select min-w-0", onInput SetParent, attribute "aria-label" "Parent project" ]
                            (option [ value "", selected (draft.parent == "") ] [ text "nothing (top level)" ]
                                :: List.map (\p -> option [ value p, selected (draft.parent == p) ] [ text p ]) (parentOptions state)
                            )
                        ]
                    , nameHint check
                    ]
                ]
            , div [ class "field" ]
                [ label [ for "np-outcome", class "field-title" ] [ text "What does done look like?" ]
                , textarea
                    [ id "np-outcome"
                    , class "input"
                    , value draft.outcome
                    , onInput SetOutcome
                    , placeholder "e.g. The Projects page ships as a table with a column picker and archive in place."
                    ]
                    []
                , span [ class "text-caption text-fg-2" ] [ text "The outcome. Optional, but a project without one is hard to review." ]
                ]
            , case state.mode of
                Create ->
                    nextActionField draft

                Edit _ ->
                    text ""
            , div [ class "flex flex-wrap gap-7" ]
                [ div [ class "field" ]
                    [ span [ id "np-status", class "field-title" ] [ text "Status" ]
                    , div [ class "segmented", attribute "role" "group", attribute "aria-labelledby" "np-status" ]
                        (List.map (statusSegment draft.status) (statusChoices state.mode))
                    ]
                , div [ class "field" ]
                    [ span [ id "np-cadence", class "field-title" ] [ text "Review every" ]
                    , div [ class "flex flex-wrap items-center gap-3" ]
                        [ div [ class "segmented", attribute "role" "group", attribute "aria-labelledby" "np-cadence" ]
                            (List.map (cadenceSegment draft.cadence) [ ( 7, "Week" ), ( 14, "2 weeks" ), ( 30, "Month" ) ])
                        , label [ class "inline-flex items-center gap-2 text-caption text-fg-2" ]
                            [ text "or"
                            , input
                                [ class "input w-20 py-2 px-3"
                                , type_ "number"
                                , Html.Attributes.min "1"
                                , value (String.fromInt draft.cadence)
                                , onInput SetCadenceText
                                , attribute "aria-label" "Custom review cadence in days"
                                ]
                                []
                            , text "days"
                            ]
                        ]
                    ]
                ]
            , case state.notice of
                Just banner ->
                    Ui.bannerView banner

                Nothing ->
                    text ""
            , div [ class "new-project-actions" ]
                ([ button [ class "btn", type_ "submit", disabled (not canSubmit) ] [ text (submitLabel state.mode) ]
                 , a [ class "btn ghost", href "/projects.html" ] [ text "Cancel" ]
                 ]
                    ++ (case state.mode of
                            Edit original ->
                                [ archiveControl state original ]

                            Create ->
                                []
                       )
                )
            ]
        , preview state
        ]


submitLabel : Mode -> String
submitLabel mode =
    case mode of
        Create ->
            "Create project"

        Edit _ ->
            "Save changes"


statusChoices : Mode -> List ( String, String )
statusChoices mode =
    case mode of
        Create ->
            [ ( "active", "Active" ), ( "on_hold", "On hold" ) ]

        Edit _ ->
            [ ( "active", "Active" ), ( "on_hold", "On hold" ), ( "completed", "Completed" ), ( "dropped", "Dropped" ) ]


nextActionField : Draft -> Html Msg
nextActionField draft =
    div [ class "field" ]
        [ label [ for "np-next", class "field-title" ] [ text "First next action" ]
        , div [ class "next-input" ]
            [ span [ class "next-box", attribute "aria-hidden" "true" ] []
            , input [ id "np-next", value draft.next, onInput SetNext, placeholder "The very next physical step" ] []
            , span [ class "pill next-pill" ] [ text "+next" ]
            ]
        , span
            [ class "text-caption"
            , classList [ ( "text-success", hasText draft.next ), ( "text-fg-2", not (hasText draft.next) ) ]
            ]
            [ text
                (if hasText draft.next then
                    "Created as a +next task in the project."

                 else
                    "Optional. Without one, the project starts out stuck."
                )
            ]
        ]


{-| Archive asks once more before it writes, since this page navigates away
and has no Undo banner; an archived project offers Restore instead. Both act on
the project as the server holds it, not on unsaved edits. -}
archiveControl : State -> Original -> Html Msg
archiveControl state original =
    if List.member original.id state.archived then
        button [ class "btn ghost ml-auto", type_ "button", disabled state.busy, onClick Restore ] [ text "Restore project" ]

    else if state.confirmArchive then
        div [ class "archive-confirm", attribute "role" "group", attribute "aria-label" "Confirm archive" ]
            [ span [ class "text-caption text-fg-2" ]
                [ text ("Archive " ++ original.id ++ "? Its open tasks leave every list and its recurring series stop.") ]
            , div [ class "flex flex-wrap gap-3" ]
                [ button [ class "btn danger", type_ "button", disabled state.busy, onClick ConfirmArchive ] [ text "Yes, archive" ]
                , button [ class "btn ghost", type_ "button", onClick CancelArchive ] [ text "Keep it" ]
                ]
            ]

    else
        button [ class "btn ghost text-warn ml-auto", type_ "button", disabled state.busy, onClick AskArchive ] [ text "Archive project" ]


statusSegment : String -> ( String, String ) -> Html Msg
statusSegment current ( status, label ) =
    segmentButton (current == status) (SetStatus status) label


cadenceSegment : Int -> ( Int, String ) -> Html Msg
cadenceSegment current ( days, label ) =
    segmentButton (current == days) (SetCadence days) label


segmentButton : Bool -> Msg -> String -> Html Msg
segmentButton on msg label =
    button
        [ type_ "button"
        , class "btn ghost"
        , classList [ ( "is-active", on ) ]
        , attribute "aria-pressed"
            (if on then
                "true"

             else
                "false"
            )
        , onClick msg
        ]
        [ text label ]


nameHint : NameCheck -> Html Msg
nameHint check =
    let
        ( cls, message ) =
            case check of
                Unnamed ->
                    ( "text-fg-2", "Spaces become hyphens." )

                Taken full ->
                    ( "text-warn", full ++ " already exists." )

                BadCharacters ->
                    ( "text-warn", "Only letters, digits, “.”, “-” and “_”." )

                Filed full ->
                    ( "text-success", "Filed as " ++ full )
    in
    span [ class ("name-hint " ++ cls), attribute "aria-live" "polite" ] [ text message ]


isWarn : NameCheck -> Bool
isWarn check =
    case check of
        Taken _ ->
            True

        BadCharacters ->
            True

        _ ->
            False


isFiled : NameCheck -> Bool
isFiled check =
    case check of
        Filed _ ->
            True

        _ ->
            False


hasText : String -> Bool
hasText raw =
    String.trim raw /= ""


preview : State -> Html Msg
preview state =
    let
        draft =
            state.draft

        full =
            fullName draft
    in
    aside [ class "new-project-preview", attribute "aria-label" "Preview" ]
        [ span [ class "eyebrow" ] [ text "How it shows in Projects" ]
        , div [ class "panel" ]
            [ div [ class "preview-head" ]
                [ div [ class "flex items-center justify-between gap-2" ]
                    [ span [ class "preview-name", classList [ ( "text-muted", full == "" ) ] ]
                        [ text
                            (if full == "" then
                                "project-name"

                             else
                                full
                            )
                        ]
                    , span [ class ("pill status-pill status-" ++ draft.status) ] [ text (ProjectTable.statusLabel draft.status) ]
                    ]
                , if hasText draft.outcome then
                    p [ class "m-0 text-ui" ] [ text (String.trim draft.outcome) ]

                  else
                    p [ class "m-0 text-ui text-fg-2 italic" ] [ text "No outcome yet" ]
                ]
            , div [ class "preview-facts" ]
                [ span [ class "text-fg-2" ] [ text "Next action" ]
                , previewNext state
                , span [ class "text-fg-2" ] [ text "Review" ]
                , span [] [ text ("every " ++ String.fromInt draft.cadence ++ " days") ]
                ]
            ]
        ]


{-| A new project's next action is the one typed into the form; an edited one's
is the next action it already has. Only an active project is stuck without one,
as the server counts it. -}
previewNext : State -> Html Msg
previewNext state =
    let
        nextAction =
            case state.mode of
                Create ->
                    if hasText state.draft.next then
                        Just (String.trim state.draft.next)

                    else
                        Nothing

                Edit original ->
                    original.nextAction
    in
    case nextAction of
        Just title ->
            span [] [ text title ]

        Nothing ->
            if state.draft.status == "active" then
                span [ class "text-warn font-semibold" ] [ text "Stuck — no next action" ]

            else
                span [ class "text-fg-2" ] [ text "None" ]


createdView : Created -> Html Msg
createdView created =
    section [ class "panel created-card", attribute "aria-label" "Project created" ]
        [ div [ class "body stack-tight" ]
            [ h2 [ class "m-0" ] [ text ("Created " ++ created.id) ]
            , p [ class "m-0 text-fg-2" ]
                [ text
                    (if created.hasNext then
                        "Its first next action is on your +next list."

                     else
                        "It has no next action yet, so it shows as stuck until you add one."
                    )
                ]
            , div [ class "actions" ]
                [ a [ class "btn", href (ProjectTable.projectHref created.id) ] [ text "Open project" ]
                , button [ class "btn ghost", type_ "button", onClick CreateAnother ] [ text "Create another" ]
                , a [ class "btn ghost", href "/projects.html" ] [ text "Back to projects" ]
                ]
            ]
        ]


savedView : String -> Html Msg
savedView savedId =
    section [ class "panel created-card", attribute "aria-label" "Project saved" ]
        [ div [ class "body stack-tight" ]
            [ h2 [ class "m-0 break-words" ] [ text ("Saved " ++ savedId) ]
            , p [ class "m-0 text-fg-2" ] [ text "The Projects page shows it as it is now." ]
            , div [ class "actions" ]
                [ a [ class "btn", href (ProjectTable.projectHref savedId) ] [ text "Open project" ]
                , a [ class "btn ghost", href "/projects.html" ] [ text "Back to projects" ]
                ]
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
