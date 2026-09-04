-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Dates exposing (format)

{-| Format an ISO-8601 timestamp the way the JS pages do via
`Intl.DateTimeFormat(undefined, { dateStyle: "medium" })` — e.g.
`"Jul 16, 2026"`.

Elm has no `Intl`; we parse with `Iso8601.toTime` and format by hand using
`Time.utc`. Tasks store dates at day granularity (the JS shows the viewer's
local time, ours shows UTC) — for a day-granularity value the calendar date
is the same either way in practice, so this is an accepted approximation,
not a faithful timezone port.

Falls back to showing the raw string (left 10 chars) if parsing fails, so a
malformed/unexpected value never crashes the view.
-}

import Iso8601
import Time


format : String -> String
format iso =
    case Iso8601.toTime iso of
        Ok posix ->
            monthAbbrev (Time.toMonth Time.utc posix)
                ++ " "
                ++ String.fromInt (Time.toDay Time.utc posix)
                ++ ", "
                ++ String.fromInt (Time.toYear Time.utc posix)

        Err _ ->
            String.left 10 iso


monthAbbrev : Time.Month -> String
monthAbbrev month =
    case month of
        Time.Jan ->
            "Jan"

        Time.Feb ->
            "Feb"

        Time.Mar ->
            "Mar"

        Time.Apr ->
            "Apr"

        Time.May ->
            "May"

        Time.Jun ->
            "Jun"

        Time.Jul ->
            "Jul"

        Time.Aug ->
            "Aug"

        Time.Sep ->
            "Sep"

        Time.Oct ->
            "Oct"

        Time.Nov ->
            "Nov"

        Time.Dec ->
            "Dec"
