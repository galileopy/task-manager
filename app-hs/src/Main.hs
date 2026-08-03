{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE TemplateHaskell #-}
{-# LANGUAGE FlexibleContexts #-}

-- | Spike: the empty shell.
--
-- Reproduces the two pieces of @app/base.js@ that every page sits inside — the
-- collapsible left rail and the light/dark toggle — and nothing else. No HTTP,
-- no task data, no command palette. The point is to answer whether Monomer can
-- carry this shell at all before any page is ported onto it.
module Main (main) where

import Control.Lens (makeLenses, (%~), (&), (.~), (^.))
import Data.IORef (IORef, newIORef)
import Data.Text (Text)
import Monomer

import Shell.DevTools (captureSink, devToolsEnabled, shotPath)
import Shell.Nav (NavItem (..), navItems)
import Shell.Theme (Palette (..), ThemeChoice (..), baseTheme, flipTheme, paletteFor)

-- The web rail is 220px expanded and shrinks to a narrow icon strip. Content
-- is a fixed-width centred column in both states, so collapsing the rail must
-- not reflow it (see the note in base.js initNavCollapse).
railExpandedWidth, railCollapsedWidth, contentWidth :: Double
railExpandedWidth = 220
railCollapsedWidth = 56
contentWidth = 860

data AppModel = AppModel
  { _navCollapsed :: Bool
  , _themeChoice :: ThemeChoice
  , _activePage :: Text
  , -- | Whether the dev-tools menu is present at all. Read once from the
    -- environment at startup; nothing in the UI can flip it.
    _devTools :: Bool
  , -- | Incremented to request a framebuffer capture. A counter rather than a
    -- flag because the widget that performs the capture renders and therefore
    -- cannot reset it — see "Shell.DevTools".
    _captureSeq :: Int
  }
  deriving (Eq, Show)

makeLenses ''AppModel

data AppEvent
  = ToggleNav
  | ToggleTheme
  | GoTo Text
  | CaptureShot
  deriving (Eq, Show)

main :: IO ()
main = do
  dev <- devToolsEnabled
  path <- shotPath
  -- Owned by main, not by the widget: a render handler has nowhere to keep
  -- state across frames, and this must survive every rebuild of the tree.
  lastShot <- newIORef 0
  startApp (initModel dev) handleEvent (buildUI lastShot path) (config dev)
  where
    initModel dev = AppModel False Dark "/" dev 0
    -- With the flag on, capture once as soon as the first frame is drawn. That
    -- makes the tool scriptable — launch, get a PNG — rather than only
    -- reachable by clicking, which is what a screen-recording grant already is.
    config dev =
      [appInitEvent CaptureShot | dev]
        <> baseConfig
    baseConfig =
      [ appWindowTitle "Tasks"
      , appWindowState (MainWindowNormal (1100, 760))
      , appTheme (baseTheme Dark)
      , appFontDef "Regular" "/System/Library/Fonts/Supplemental/Arial.ttf"
      , appFontDef "Bold" "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
      , appFontDef "Mono" "/System/Library/Fonts/Supplemental/Andale Mono.ttf"
      -- Monomer resolves a glyph in one font with no fallback, and Arial covers
      -- only 2792 codepoints — none of the symbols below. Arial Unicode covers
      -- 38917, including full Latin, so the chrome buttons use it for glyph and
      -- label together rather than mixing fonts inside one caption.
      , appFontDef "Icons" "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
      ]

handleEvent
  :: WidgetEnv AppModel AppEvent
  -> WidgetNode AppModel AppEvent
  -> AppModel
  -> AppEvent
  -> [AppEventResponse AppModel AppEvent]
handleEvent _wenv _node model evt = case evt of
  ToggleNav -> [Model (model & navCollapsed %~ not)]
  ToggleTheme -> [Model (model & themeChoice %~ flipTheme)]
  GoTo page -> [Model (model & activePage .~ page)]
  CaptureShot -> [Model (model & captureSeq %~ (+ 1))]

buildUI
  :: IORef Int
  -> FilePath
  -> WidgetEnv AppModel AppEvent
  -> AppModel
  -> WidgetNode AppModel AppEvent
buildUI lastShot path _wenv model =
  themeSwitch (baseTheme choice) $
    hstack [rail pal model sink, contentPane pal model]
  where
    choice = model ^. themeChoice
    pal = paletteFor choice
    -- Zero-size and only in the tree when dev tools are on, so a normal run
    -- renders exactly the widgets it did before this existed.
    sink
      | model ^. devTools = [captureSink lastShot _captureSeq path]
      | otherwise = []

-- | Left rail: toggle on top, destinations in the middle, theme button pinned
-- to the bottom by the filler — the same three groups base.js builds
-- (.aside-tools / .aside-nav / .aside-actions).
rail
  :: Palette
  -> AppModel
  -> [WidgetNode AppModel AppEvent]
  -- ^ Invisible dev widgets to keep in the tree; empty in a normal run.
  -> WidgetNode AppModel AppEvent
rail pal model sink =
  vstack children
    `styleBasic`
      [ width railWidth
      , bgColor (palSurface pal)
      , borderR 1 (palBorder pal)
      , padding 8
      ]
  where
    collapsed = model ^. navCollapsed
    railWidth = if collapsed then railCollapsedWidth else railExpandedWidth
    children =
      [navToggle pal collapsed]
        <> [navList pal model | not collapsed]
        <> [filler]
        <> devMenu pal model
        <> [themeToggle pal (model ^. themeChoice) collapsed]
        <> sink

-- | Dev-only actions, above the theme toggle. Absent entirely unless the
-- environment flag is set — this is not a disabled button, it is no button.
devMenu :: Palette -> AppModel -> [WidgetNode AppModel AppEvent]
devMenu pal model
  | not (model ^. devTools) = []
  | model ^. navCollapsed = [shotButton "\9635"]
  | otherwise = [devLabel, shotButton "\9635  Capture PNG"]
  where
    shotButton caption = iconButton pal caption CaptureShot
    devLabel =
      label "DEV"
        `styleBasic`
          [ textFont "Icons"
          , textSize 10
          , textColor (palMuted pal)
          , paddingT 8
          , paddingL 8
          ]

-- U+25E7, a square with its left half filled — reads as a panel with a rail.
navToggle :: Palette -> Bool -> WidgetNode AppModel AppEvent
navToggle pal collapsed =
  iconButton pal caption ToggleNav
  where
    caption = if collapsed then "\9703" else "\9703  Collapse"

themeToggle :: Palette -> ThemeChoice -> Bool -> WidgetNode AppModel AppEvent
themeToggle pal choice collapsed =
  iconButton pal caption ToggleTheme
  where
    glyph = case choice of
      Dark -> "\9728"
      Light -> "\9790"
    caption
      | collapsed = glyph
      | otherwise = glyph <> label'
    label' = case choice of
      Dark -> "  Light mode"
      Light -> "  Dark mode"

-- | Chrome button: quiet until hovered, matching the rail's icon buttons. Uses
-- the Icons font for the whole caption, since the glyph and its label share one
-- text run and only that font has both.
iconButton :: Palette -> Text -> AppEvent -> WidgetNode AppModel AppEvent
iconButton pal caption evt =
  button caption evt
    `styleBasic`
      [ bgColor transparent
      , textColor (palFg pal)
      , textFont "Icons"
      , border 0 transparent
      , padding 8
      , textLeft
      ]
    `styleHover` [bgColor (palAccentSoft pal), textColor (palAccent pal)]

navList :: Palette -> AppModel -> WidgetNode AppModel AppEvent
navList pal model =
  vstack (map row navItems)
    `styleBasic` [paddingT 12]
  where
    row item
      | navKey item == model ^. activePage = activeRow item
      | otherwise = restRow item
    activeRow item =
      button (navLabel item) (GoTo (navKey item))
        `styleBasic`
          [ bgColor (palAccent pal)
          , textColor (palOnAccent pal)
          , textFont "Bold"
          , border 0 transparent
          , radius 4
          , padding 8
          , textLeft
          ]
    restRow item =
      button (navLabel item) (GoTo (navKey item))
        `styleBasic` [bgColor transparent, textColor (palFg pal), border 0 transparent, radius 4, padding 8, textLeft]
        `styleHover` [bgColor (palAccentSoft pal), textColor (palAccent pal)]

-- | Empty content pane. Fixed-width and centred so that collapsing the rail
-- widens the gutter rather than reflowing the column.
contentPane :: Palette -> AppModel -> WidgetNode AppModel AppEvent
contentPane pal model =
  box_ [alignCenter, alignTop] column
    `styleBasic` [bgColor (palBg pal), padding 24]
  where
    column =
      vstack
        [ label (currentLabel model)
            `styleBasic` [textFont "Bold", textSize 22, textColor (palFg pal)]
        , spacer
        , label "Empty shell. No data wired yet."
            `styleBasic` [textColor (palMuted pal)]
        ]
        `styleBasic` [width contentWidth]

currentLabel :: AppModel -> Text
currentLabel model =
  case filter ((== model ^. activePage) . navKey) navItems of
    (item : _) -> navLabel item
    [] -> model ^. activePage
