{-# LANGUAGE OverloadedStrings #-}

-- | The nav destinations, ported from @app/commands.js@.
--
-- 'navKey' keeps the web route as the identity so that wiring a page later is
-- mechanical: the key is already the path its data lives behind.
module Shell.Nav
  ( NavItem (..)
  , navItems
  ) where

import Data.Text (Text)

data NavItem = NavItem
  { navLabel :: Text
  , navKey :: Text
  }

navItems :: [NavItem]
navItems =
  [ NavItem "Dashboard" "/"
  , NavItem "Capture" "/capture.html"
  , NavItem "Inbox" "/inbox.html"
  , NavItem "Today" "/today.html"
  , NavItem "Ready" "/ready.html"
  , NavItem "Projects" "/projects.html"
  , NavItem "Waiting on" "/waiting.html"
  , NavItem "Someday / Maybe" "/someday.html"
  , NavItem "Tickler" "/tickler.html"
  , NavItem "Weekly review" "/weekly-review.html"
  , NavItem "Settings" "/settings.html"
  ]
