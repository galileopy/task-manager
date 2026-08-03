{-# LANGUAGE OverloadedStrings #-}

-- | Dev-only tooling, gated behind an environment flag.
--
-- The capture path exists because reading the screen needs a macOS
-- Screen-Recording grant, captures whatever else is on the display, and is
-- attributed through the process tree (tmux breaks it). Reading our own
-- framebuffer needs no permission and can only ever contain this window.
--
-- Why it is shaped this way: @glReadPixels@ reads the /current/ GL context,
-- and that context is only current on monomer's render thread inside a frame.
-- A @Task@ or @Producer@ runs on another thread and would read nothing. The
-- supported hook is @Renderer.createRawTask@, which monomer drains mid-frame
-- (@renderRawTasks@) — and the only thing handed a 'Renderer' is a widget's
-- render handler. Hence 'captureSink': an invisible zero-size widget whose
-- sole job is to hold that hook.
module Shell.DevTools
  ( devToolsEnabled
  , shotPath
  , captureSink
  ) where

import Codec.Picture (Image (..), PixelRGBA8, writePng)
import Control.Monad (when)
import Data.Default (def)
import Data.IORef (IORef, readIORef, writeIORef)
import Data.Word (Word8)
import Foreign.Marshal.Array (peekArray, withArray)
import Foreign.Ptr (castPtr)
import Graphics.GL
import System.Environment (lookupEnv)

import qualified Data.Vector.Storable as VS
import qualified Data.Vector.Storable.Mutable as VSM
import qualified Monomer.Lens as L

import Control.Lens ((^.))
import Monomer.Widgets.Single

-- | Dev tools are off unless @TASKS_SHELL_DEVTOOLS=1@. Anything other than
-- exactly @1@ is off, so a stale empty value cannot switch them on.
devToolsEnabled :: IO Bool
devToolsEnabled = (== Just "1") <$> lookupEnv "TASKS_SHELL_DEVTOOLS"

-- | Where a capture is written. Override with @TASKS_SHELL_SHOT@.
shotPath :: IO FilePath
shotPath = maybe "/tmp/tasks-shell-shot.png" id <$> lookupEnv "TASKS_SHELL_SHOT"

{-|
An invisible widget that writes a PNG of the window when a counter in the model
advances.

The counter, rather than a @Bool@, is deliberate: a render handler cannot emit
requests, so it has no way to reset a flag it just consumed. Comparing the
model's counter against an 'IORef' of the last value captured makes the effect
fire exactly once per increment, with no model write from render.
-}
captureSink
  :: IORef Int         -- ^ Last counter value captured. Created once, in @main@.
  -> (s -> Int)        -- ^ Reads the capture counter out of the model.
  -> FilePath          -- ^ Destination.
  -> WidgetNode s e
captureSink lastRef getSeq path = defaultWidgetNode "captureSink" widget
  where
    widget = createSingle () def
      { singleGetSizeReq = \_ _ -> (fixedSize 0, fixedSize 0)
      , singleRender = render
      }

    render wenv _node renderer = do
      let wanted = getSeq (wenv ^. L.model)
      captured <- readIORef lastRef
      when (wanted > captured) $ do
        -- Claim it before queueing, so the next frame does not queue again.
        writeIORef lastRef wanted
        createRawTask renderer (writeFramebufferPng path)

-- | Read the whole framebuffer and write it as a PNG.
--
-- Must run with monomer's GL context current — i.e. only from inside a
-- @createRawTask@ action.
writeFramebufferPng :: FilePath -> IO ()
writeFramebufferPng path = do
  (w, h) <- viewportSize
  when (w > 0 && h > 0) $ do
    pixels <- readPixelsRGBA w h
    writePng path (Image w h (flipRows w h pixels) :: Image PixelRGBA8)

-- | Physical pixel size from GL itself, not the logical window size — on a
-- Retina display the drawable is a multiple of the viewport, and
-- @glReadPixels@ works in physical pixels.
viewportSize :: IO (Int, Int)
viewportSize =
  withArray [0, 0, 0, 0] $ \ptr -> do
    glGetIntegerv GL_VIEWPORT ptr
    vals <- peekArray 4 ptr
    pure $ case vals of
      [_, _, w, h] -> (fromIntegral w, fromIntegral h)
      _ -> (0, 0)

readPixelsRGBA :: Int -> Int -> IO (VS.Vector Word8)
readPixelsRGBA w h = do
  buf <- VSM.new (w * h * 4)
  VSM.unsafeWith buf $ \ptr -> do
    -- Rows are tightly packed; the default 4-byte alignment would skew any
    -- width whose row length is not already a multiple of 4.
    glPixelStorei GL_PACK_ALIGNMENT 1
    glReadPixels 0 0 (fromIntegral w) (fromIntegral h) GL_RGBA GL_UNSIGNED_BYTE (castPtr ptr)
  VS.unsafeFreeze buf

-- | GL's origin is bottom-left and PNG's is top-left, so the rows come back
-- upside down.
flipRows :: Int -> Int -> VS.Vector Word8 -> VS.Vector Word8
flipRows w h pixels =
  VS.concat [VS.slice ((h - 1 - row) * stride) stride pixels | row <- [0 .. h - 1]]
  where
    stride = w * 4
