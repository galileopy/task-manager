-- SPDX-License-Identifier: AGPL-3.0-only
-- Copyright (c) 2026 Galileo Sanchez

module Reference exposing (main)

{-| The Reference page: every project's reference card.

A `BucketPage` over the dashboard view model's `reference` bucket, rendered as
the shared `CatalogTable`. A card is not work — its annotations hold its
project's links, paths and resume commands — so the menu offers neither "Next"
nor "Someday": filing a card as work is a deliberate edit, not a row action.
-}

import BucketPage


main : Program () BucketPage.Model BucketPage.Msg
main =
    BucketPage.program
        { bucket = "reference"
        , emptyMessage = "No reference cards."
        , rowOpts = { showNext = False, hideSomeday = True }
        }
