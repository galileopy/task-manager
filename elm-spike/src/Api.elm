module Api exposing
    ( Task
    , taskDecoder
    , taskUrl
    , getTasks
    , completeTask
    , dropTask
    , tickTask
    , patchTask
    , httpErrorLabel
    , optionalField
    )

{-| Shared API surface for the elm-spike pages (Tickler, Inbox): the `Task`
record + decoder (a superset of fields both pages use, aligned with the real
payload from `GET /api/v1/tasks/inbox` and `GET /api/v1/tasks/tickler`), URL
builders, and the HTTP helpers with the method/tracker boilerplate hidden.
Page-specific `Msg` wiring stays in each page — every helper here takes the
page's own `toMsg` so it can plug straight into that page's `update`.
-}

import Http
import Json.Decode as D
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
        |> andMap (D.field "id" D.string)
        |> andMap (D.field "title" D.string)
        |> andMap (D.field "status" D.string)
        |> andMap (D.field "projectId" (D.nullable D.string))
        |> andMap (D.field "context" (D.nullable D.string))
        |> andMap (D.field "energy" (D.nullable D.string))
        |> andMap (D.field "timeEstimateMinutes" (D.nullable D.int))
        |> andMap (D.field "waitingOn" (D.nullable D.string))
        |> andMap (D.field "notes" (D.nullable D.string))
        |> andMap (D.field "deferUntil" (D.nullable D.string))
        |> andMap (D.field "createdAt" D.string)
        |> andMap (optionalField "ageDays" D.int)
        |> andMap (D.field "dueAt" (D.nullable D.string))
        |> andMap (D.field "priority" (D.nullable D.string))
        |> andMap (D.field "tags" (D.list D.string))
        |> andMap (D.field "parentTaskId" (D.nullable D.string))


andMap : D.Decoder a -> D.Decoder (a -> b) -> D.Decoder b
andMap =
    D.map2 (|>)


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


{-| POST a task action (`/complete`, `/drop`, `/tick`, …) with a JSON body,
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


tickTask : (Result Http.Error () -> msg) -> String -> String -> Cmd msg
tickTask toMsg id date =
    postAction toMsg (taskUrl id ++ "/tick") (E.object [ ( "date", E.string date ) ])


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
