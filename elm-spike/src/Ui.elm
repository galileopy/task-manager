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
    )

{-| Shared view helpers duplicated across the elm-spike pages (Tickler,
Inbox): banner variants, the empty-state placeholder, task meta tags, and
the busy-disable action-button pattern.
-}

import Api exposing (Task)
import Dates
import Html exposing (Html, button, div, span, text)
import Html.Attributes exposing (class, disabled, hidden)
import Html.Events exposing (onClick)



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
