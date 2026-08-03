{-# LANGUAGE OverloadedStrings #-}

-- | The two palettes from @app/tailwind.src.css@, ported as data.
--
-- The CSS drives colours through @data-theme@ on @<html>@ and a set of
-- @--color-*@ custom properties. Monomer has no cascade, so the same tokens
-- become a record we thread explicitly and a 'Theme' for the widget defaults.
module Shell.Theme
  ( ThemeChoice (..)
  , flipTheme
  , Palette (..)
  , paletteFor
  , baseTheme
  ) where

import Control.Lens ((&), (.~))
import Monomer
import qualified Monomer.Lens as L

data ThemeChoice = Light | Dark
  deriving (Eq, Show)

flipTheme :: ThemeChoice -> ThemeChoice
flipTheme Light = Dark
flipTheme Dark = Light

-- | Mirrors the @--color-*@ tokens the web app styles against.
data Palette = Palette
  { palBg :: Color
  , palSurface :: Color
  , palFg :: Color
  , palMuted :: Color
  , palAccent :: Color
  , palAccentSoft :: Color
  , palOnAccent :: Color
  , palBorder :: Color
  }

paletteFor :: ThemeChoice -> Palette
paletteFor Light =
  Palette
    { palBg = rgbHex "#fdf6e3"
    , palSurface = rgbHex "#eee8d5"
    , palFg = rgbHex "#073642"
    , palMuted = rgbHex "#93a1a1"
    , palAccent = rgbHex "#268bd2"
    , palAccentSoft = rgbHex "#dce9f2"
    , palOnAccent = rgbHex "#fdf6e3"
    , palBorder = rgbHex "#d8d0b8"
    }
paletteFor Dark =
  Palette
    { palBg = rgbHex "#2f4c76"
    , palSurface = rgbHex "#3a5a89"
    , palFg = rgbHex "#eee8d5"
    , palMuted = rgbHex "#9aabc8"
    , palAccent = rgbHex "#e16994"
    , palAccentSoft = rgbHex "#4a5f88"
    , palOnAccent = rgbHex "#2b1019"
    , palBorder = rgbHex "#4a6a9c"
    }

-- | Widget defaults. Only the window clear colour is overridden here; the
-- shell styles its own widgets from the 'Palette' so there is one place to
-- look when a colour is wrong.
baseTheme :: ThemeChoice -> Theme
baseTheme choice =
  start & L.clearColor .~ palBg (paletteFor choice)
  where
    start = case choice of
      Light -> lightTheme
      Dark -> darkTheme
