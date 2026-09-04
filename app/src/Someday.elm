-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Someday exposing (main)

{-| The Someday/Maybe page: everything parked without a date.

A `BucketPage` over the dashboard view model's `someday` bucket, rendered as the
shared `CatalogTable` — the same rows, row menu and inline forms as the
dashboard. `hideSomeday` drops the menu's "Someday" item: every row here is
already there.
-}

import BucketPage


main : Program () BucketPage.Model BucketPage.Msg
main =
    BucketPage.program
        { bucket = "someday"
        , emptyMessage = "Nothing is parked in someday/maybe."
        , rowOpts = { showNext = True, hideSomeday = True }
        }
