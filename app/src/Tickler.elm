-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Tickler exposing (main)

{-| The Tickler page: everything deferred to a date.

A `BucketPage` over the dashboard view model's `tickler` bucket, rendered as the
shared `CatalogTable`. The return date is the row's due metaBit ("due <date> ·
+Nd"), and waking a task early is the menu's "Next".
-}

import BucketPage


main : Program () BucketPage.Model BucketPage.Msg
main =
    BucketPage.program
        { bucket = "tickler"
        , emptyMessage = "No tasks are deferred right now."
        , rowOpts = { showNext = True, hideSomeday = False }
        }
