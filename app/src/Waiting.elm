-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Waiting exposing (main)

{-| The Waiting page: everything blocked on somebody else.

A `BucketPage` over the dashboard view model's `waiting` bucket, rendered as the
shared `CatalogTable`. Each row surfaces its blocker ("Waiting on: X") under the
title, and the menu's "Blocker…" item opens the inline form prefilled with it.

Leaving the bucket is the menu's "Next": the server clears `waitingon` whenever
the `waiting` tag comes off (TaskService.modify), so that move already *is* "no
longer blocked" and no separate clear action is needed.
-}

import BucketPage


main : Program () BucketPage.Model BucketPage.Msg
main =
    BucketPage.program
        { bucket = "waiting"
        , emptyMessage = "Nothing is waiting right now."
        , rowOpts = { showNext = True, hideSomeday = False }
        }
