-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Api exposing
    ( Task
    , taskDecoder
    , taskUrl
    , getTasks
    , completeTask
    , dropTask
    , startTask
    , stopTask
    , annotateTask
    , tickTask
    , patchTask
    , setWaiting
    , setFlowStage
    , moveTask
    , httpErrorLabel
    , optionalField
    )

{-| Shared API surface for the app pages (Tickler, Inbox): the `Task`
record + decoder (a superset of fields both pages use, aligned with the real
payload from `GET /api/v1/tasks/inbox` and `GET /api/v1/tasks/tickler`), URL
builders, and the HTTP helpers with the method/tracker boilerplate hidden.
Page-specific `Msg` wiring stays in each page — every helper here takes the
page's own `toMsg` so it can plug straight into that page's `update`.
-}

import Http
import Json.Decode as D
import Json.Decode.Pipeline exposing (custom, required)
import Json.Encode as E



-- MODEL


type alias Task =
    { id : String
    , title : String
    , status : String
    , projectId : Maybe String
    , context : Maybe String
    , energy : Maybe String
    , timeEstimateMinutes : Maybe Int
    , waitingOn : Maybe String
    , notes : Maybe String
    , deferUntil : Maybe String
    , createdAt : String
    , ageDays : Maybe Int
    , dueAt : Maybe String
    , priority : Maybe String
    , tags : List String
    , parentTaskId : Maybe String
    }



-- DECODER


taskDecoder : D.Decoder Task
taskDecoder =
    D.succeed Task
        |> required "id" D.string
        |> required "title" D.string
        |> required "status" D.string
        |> required "projectId" (D.nullable D.string)
        |> required "context" (D.nullable D.string)
        |> required "energy" (D.nullable D.string)
        |> required "timeEstimateMinutes" (D.nullable D.int)
        |> required "waitingOn" (D.nullable D.string)
        |> required "notes" (D.nullable D.string)
        |> required "deferUntil" (D.nullable D.string)
        |> required "createdAt" D.string
        |> custom (optionalField "ageDays" D.int)
        |> required "dueAt" (D.nullable D.string)
        |> required "priority" (D.nullable D.string)
        |> required "tags" (D.list D.string)
        |> required "parentTaskId" (D.nullable D.string)


{-| Some list endpoints (today/waiting/someday) add `ageDays`; others
(ready, tickler, inbox) never send it. Missing (or unparsable) -> Nothing. -}
optionalField : String -> D.Decoder a -> D.Decoder (Maybe a)
optionalField name decoder =
    D.maybe (D.field name decoder)



-- URL BUILDERS


taskUrl : String -> String
taskUrl id =
    "/api/v1/tasks/" ++ id



-- HTTP HELPERS


{-| GET any JSON endpoint into `msg` — the caller supplies the decoder for its
own response shape (a bare list for `/tasks/tickler`, `{ items: [...] }` for
`/tasks/inbox`, etc.) since that envelope differs per page.
-}
getTasks : (Result Http.Error a -> msg) -> D.Decoder a -> String -> Cmd msg
getTasks toMsg decoder url =
    Http.get { url = url, expect = Http.expectJson toMsg decoder }


{-| POST a task action (`/complete`, `/drop`, `/tickler`, …) with a JSON body,
hiding the tracker/timeout boilerplate.
-}
postAction : (Result Http.Error () -> msg) -> String -> E.Value -> Cmd msg
postAction toMsg url body =
    Http.post
        { url = url
        , body = Http.jsonBody body
        , expect = Http.expectWhatever toMsg
        }


completeTask : (Result Http.Error () -> msg) -> String -> Cmd msg
completeTask toMsg id =
    postAction toMsg (taskUrl id ++ "/complete") (E.object [])


dropTask : (Result Http.Error () -> msg) -> String -> Cmd msg
dropTask toMsg id =
    postAction toMsg (taskUrl id ++ "/drop") (E.object [])


startTask : (Result Http.Error () -> msg) -> String -> Cmd msg
startTask toMsg id =
    postAction toMsg (taskUrl id ++ "/start") (E.object [])


stopTask : (Result Http.Error () -> msg) -> String -> Cmd msg
stopTask toMsg id =
    postAction toMsg (taskUrl id ++ "/stop") (E.object [])


annotateTask : (Result Http.Error () -> msg) -> String -> String -> Cmd msg
annotateTask toMsg id note =
    postAction toMsg (taskUrl id ++ "/annotate") (E.object [ ( "note", E.string note ) ])


{-| Place a task directly above (`"before"`) or below (`"after"`) the anchor
task in the work order. -}
moveTask : (Result Http.Error () -> msg) -> String -> String -> String -> Cmd msg
moveTask toMsg id placement anchorId =
    postAction toMsg (taskUrl id ++ "/move") (E.object [ ( placement, E.string anchorId ) ])


tickTask : (Result Http.Error () -> msg) -> String -> String -> Cmd msg
tickTask toMsg id date =
    postAction toMsg (taskUrl id ++ "/tickler") (E.object [ ( "date", E.string date ) ])


{-| Move a task to a flow stage. The server files it in the bucket the stage
implies (and completes it at the last stage), so the client sends the stage only.
-}
setFlowStage : (Result Http.Error () -> msg) -> String -> String -> Cmd msg
setFlowStage toMsg id stage =
    postAction toMsg (taskUrl id ++ "/flowstage") (E.object [ ( "stage", E.string stage ) ])


{-| Park a task in the waiting bucket, blocked on `who`.

The one wire contract for "this is waiting on somebody", shared by the inline
widget on the list pages and the dashboard's row form — both used to
spell the same two-field body out for themselves. `who` must be non-empty: the
server rejects a blank blocker, and the two fields move together (it clears
`waitingon` whenever the `waiting` tag comes off).
-}
setWaiting : (Result Http.Error () -> msg) -> String -> String -> Cmd msg
setWaiting toMsg id who =
    patchTask toMsg
        id
        (E.object
            [ ( "status", E.string "waiting" )
            , ( "waitingOn", E.string who )
            ]
        )


{-| PATCH a task with an arbitrary JSON body (deferUntil, clarify fields, …). -}
patchTask : (Result Http.Error () -> msg) -> String -> E.Value -> Cmd msg
patchTask toMsg id body =
    Http.request
        { method = "PATCH"
        , headers = []
        , url = taskUrl id
        , body = Http.jsonBody body
        , expect = Http.expectWhatever toMsg
        , timeout = Nothing
        , tracker = Nothing
        }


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
