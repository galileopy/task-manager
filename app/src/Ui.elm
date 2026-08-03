module Ui exposing
    ( Banner
    , success
    , warn
    , bannerView
    , hiddenBannerView
    , emptyState
    , metaTag
    , metaFragments
    , actionButton
    , ageLabel
    , ModalConfig
    , modal
    , TextFieldConfig
    , textField
    , NumberFieldConfig
    , numberField
    , SelectFieldConfig
    , selectField
    , icon
    )

{-| Shared view helpers duplicated across the app pages (Tickler,
Inbox): banner variants, the empty-state placeholder, task meta tags, and
the busy-disable action-button pattern.
-}

import Api exposing (Task)
import Dates
import Html exposing (Html, button, div, h2, header, input, label, option, select, span, text)
import Html.Attributes exposing (attribute, class, disabled, for, hidden, id, selected, type_, value)
import Html.Events exposing (onClick, onInput, stopPropagationOn)
import Json.Decode as D



-- BANNER


type alias Banner =
    { message : String, variant : String }


success : String -> Banner
success message =
    { message = message, variant = "success" }


warn : String -> Banner
warn message =
    { message = message, variant = "warn" }


bannerView : Banner -> Html msg
bannerView banner =
    div [ class ("banner " ++ banner.variant) ] [ text banner.message ]


{-| An always-present, currently-empty banner slot (Inbox renders this so the
layout doesn't jump when a banner later appears).
-}
hiddenBannerView : Html msg
hiddenBannerView =
    div [ class "banner", hidden True ] []



-- EMPTY STATE


emptyState : Bool -> String -> Html msg
emptyState show message =
    div
        [ class "p-6 border border-dashed border-rule rounded-2 text-fg-2 bg-bg-soft"
        , hidden (not show)
        ]
        [ text message ]



-- TASK META


metaTag : String -> Html msg
metaTag fragment =
    span [ class "tag" ] [ text fragment ]


metaFragments : Task -> List String
metaFragments task =
    List.filterMap identity
        [ Just (Maybe.withDefault "@anywhere" task.context)
        , Just (Maybe.withDefault "energy open" task.energy)
        , Just
            (case task.timeEstimateMinutes of
                Just minutes ->
                    String.fromInt minutes ++ " min"

                Nothing ->
                    "time open"
            )
        , Maybe.map (\who -> "waiting on " ++ who) task.waitingOn
        , Maybe.map (\date -> "deferred until " ++ Dates.format date) task.deferUntil
        ]



-- AGE LABEL


{-| Mirrors ageLabel() in base.js. -}
ageLabel : Int -> String
ageLabel days =
    if days <= 0 then
        "Today"

    else if days == 1 then
        "1 day old"

    else
        String.fromInt days ++ " days old"



-- ACTION BUTTON (busy-disable pattern)


actionButton : Bool -> String -> Bool -> msg -> Html msg
actionButton busy label danger msg =
    button
        [ class
            (if danger then
                "btn ghost danger"

             else
                "btn ghost"
            )
        , disabled busy
        , onClick msg
        ]
        [ text label ]



-- MODAL SHELL


{-| Config for the shared modal shell. `noOp` is a message that does nothing
on `update` — it's what the content wrapper's `stopPropagationOn "click"`
decodes to, which is the whole point: clicking anywhere inside the modal
must not bubble to the backdrop and hit `onClose` (see commit 1f14c97,
the backdrop-click bug this shell makes structurally impossible).
-}
type alias ModalConfig msg =
    { onClose : msg
    , noOp : msg
    , kicker : String
    , title : String
    }


{-| The shared modal shell: backdrop (click closes), content wrapper (click
stays inside), sticky header with kicker/title and a Close button. `body` is
the caller's form/content, rendered inside the content wrapper below the
header.
-}
modal : ModalConfig msg -> List (Html msg) -> Html msg
modal config body =
    div
        [ class "modal-backdrop", onClick config.onClose ]
        [ div
            [ class "w-[min(720px,100%)] max-h-[90vh] overflow-auto border border-solid border-rule rounded-3 bg-bg [box-shadow:var(--shadow-lg)]"
            , stopPropagationOn "click" (D.succeed ( config.noOp, True ))
            ]
            (modalHeader config :: body)
        ]


modalHeader : ModalConfig msg -> Html msg
modalHeader config =
    header [ class "sticky top-0 bg-bg-2 py-4 px-5 flex justify-between items-center [border-bottom:1px_solid_var(--color-rule)]" ]
        [ div [ class "stack-tight" ]
            [ Html.p [ class "text-muted text-label font-semibold tracking-label leading-label mb-2 uppercase" ] [ text config.kicker ]
            , h2 [] [ text config.title ]
            ]
        , button [ class "btn ghost", type_ "button", onClick config.onClose ] [ text "Close" ]
        ]



-- FORM FIELDS


{-| The `label` + wrapping `div.field` markup shared by every labeled form
control across Settings, Ready's edit modal, and Inbox's clarify modal.
-}
labeledField : String -> String -> List (Html msg) -> Html msg
labeledField fieldId labelText controls =
    div [ class "field" ]
        (label [ for fieldId ] [ text labelText ] :: controls)


{-| A labeled single-line text input. `attrs` is an escape hatch for any
extra attribute a call site needs (none currently do; kept for parity with
`numberField`).
-}
type alias TextFieldConfig msg =
    { id : String
    , label : String
    , value : String
    , onInput : String -> msg
    , attrs : List (Html.Attribute msg)
    }


textField : TextFieldConfig msg -> Html msg
textField config =
    labeledField config.id
        config.label
        [ input
            ([ class "input", id config.id, type_ "text", value config.value, onInput config.onInput ] ++ config.attrs)
            []
        ]


{-| A labeled numeric input. Bakes in `min="1"`, the value every current
call site (Settings' thresholds, Ready/Inbox's time estimate) uses.
-}
type alias NumberFieldConfig msg =
    { id : String
    , label : String
    , value : String
    , onInput : String -> msg
    , attrs : List (Html.Attribute msg)
    }


numberField : NumberFieldConfig msg -> Html msg
numberField config =
    labeledField config.id
        config.label
        [ input
            ([ class "input", id config.id, type_ "number", Html.Attributes.min "1", value config.value, onInput config.onInput ] ++ config.attrs)
            []
        ]


{-| A labeled `<select>` built from `(value, label)` option pairs. Matches
Ready's and Inbox's `selectInput` exactly (no `id` on the `select` itself —
that's the existing DOM, unchanged).
-}
type alias SelectFieldConfig msg =
    { id : String
    , label : String
    , value : String
    , onInput : String -> msg
    , options : List ( String, String )
    }


selectField : SelectFieldConfig msg -> Html msg
selectField config =
    labeledField config.id
        config.label
        [ select [ class "input", onInput config.onInput ]
            (List.map
                (\( v, l ) -> option [ value v, selected (v == config.value) ] [ text l ])
                config.options
            )
        ]



-- ICONS


{-| An inline SVG icon, rendered through the `<inner-html>` custom element — the
same trick `Dashboard.rawHtml` uses. Elm 0.19's XSS guard rewrites a direct
`property "innerHTML"` to `data-innerHTML`, and `elm/svg` isn't a dependency, so
we hand a fixed in-source SVG string to `<inner-html>` and it assigns its own
`innerHTML`. The markup is a constant (no external request — CSP-safe) sized to
`1em` and drawn with `currentColor`, so an icon takes the text colour of the
button it sits in. Unknown names render an empty `<svg>`. The host page must
define the `<inner-html>` element (dashboard.html does).
-}
icon : String -> Html msg
icon name =
    Html.node "inner-html"
        [ class "icon", attribute "aria-hidden" "true", attribute "content" (iconSvg name) ]
        []


iconSvg : String -> String
iconSvg name =
    "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"1em\" height=\"1em\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" focusable=\"false\">"
        ++ iconBody name
        ++ "</svg>"


{-| The path/shape markup for each named icon (feather-style, 24×24). Add a case
to grow the set. -}
iconBody : String -> String
iconBody name =
    case name of
        "dots" ->
            -- vertical kebab (the row actions menu)
            "<circle cx=\"12\" cy=\"5\" r=\"1.7\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"12\" cy=\"12\" r=\"1.7\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"12\" cy=\"19\" r=\"1.7\" fill=\"currentColor\" stroke=\"none\"/>"

        "copy" ->
            "<rect x=\"9\" y=\"9\" width=\"12\" height=\"12\" rx=\"2\"/><path d=\"M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1\"/>"

        "check" ->
            "<path d=\"M20 6 9 17l-5-5\"/>"

        "moon" ->
            "<path d=\"M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z\"/>"

        "clock" ->
            "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7.5V12l3 1.8\"/>"

        "edit" ->
            "<path d=\"M12 20h9\"/><path d=\"M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z\"/>"

        "square" ->
            "<rect x=\"6\" y=\"6\" width=\"12\" height=\"12\" rx=\"1.5\"/>"

        "arrow-right" ->
            "<path d=\"M5 12h14\"/><path d=\"M13 6l6 6-6 6\"/>"

        "user" ->
            -- head + shoulders (the waiting-on-somebody action)
            "<path d=\"M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2\"/><circle cx=\"12\" cy=\"7\" r=\"4\"/>"

        "trash" ->
            -- bin with lid (the destructive drop action)
            "<path d=\"M4 7h16\"/><path d=\"M10 4h4a1 1 0 0 1 1 1v2H9V5a1 1 0 0 1 1-1z\"/><path d=\"M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13\"/>"

        _ ->
            ""
