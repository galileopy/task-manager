# Design — Galileo's Solarized (Light)

Solarized light is the only theme in scope. The token set below is the source of truth; component and primitive rules read these CSS custom properties.

## Design tokens

```css
:root {
  /* surface */
  --bg:       #fdf6e3;          /* base3 — page background */
  --bg-2:     #eee8d5;          /* base2 — card headers, toolbar */
  --code-bg:  #eee8d5;          /* inline + block code */
  --rule:     #d5cfb6;          /* outlines, dividers */

  /* text */
  --fg:       #073642;          /* base02 — body */
  --fg-2:     #586e75;          /* base01 — secondary */
  --muted:    #93a1a1;          /* base1 — tertiary, placeholders */
  --strong:   #002b36;          /* base03 — bold, headings */
  --em:       #93a1a1;          /* italic, placeholders */

  /* accent */
  --accent:    #268bd2;         /* blue — links, primary button, active */
  --accent-2:  #2aa198;         /* cyan — hover outline, soft fills */
  --label-fg:  #586e75;         /* pill text, inline code */
  --on-accent: #fdf6e3;         /* text on primary button / badge */

  /* semantic */
  --warn:    #cb4b16;           /* orange — destructive, blocking */
  --success: #859900;           /* green — approval, resolved */
  --warning: #b58900;           /* yellow — nitpick, caution */
  --info:    #6c71c4;           /* violet — question, neutral note */

  /* spacing */
  --sp-1: 4px;
  --sp-2: 6px;
  --sp-3: 8px;
  --sp-4: 12px;
  --sp-5: 16px;
  --sp-6: 20px;
  --sp-7: 24px;
  --sp-8: 32px;

  /* radius */
  --r-0: 3px;
  --r-1: 4px;
  --r-2: 6px;
  --r-3: 8px;
  --r-4: 10px;

  /* elevation */
  --shadow-md: 0 4px 14px rgba(7, 54, 66, 0.12);
  --shadow-lg: 0 6px 20px rgba(7, 54, 66, 0.18);

  /* type */
  --font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
  --font-mono: "SF Mono", Menlo, Consolas, ui-monospace, monospace;
}
```

## Color

Solarized light ramp.

### Surface

| Token | Hex | Use |
| --- | --- | --- |
| `--bg` | `#fdf6e3` | Page background |
| `--bg-2` | `#eee8d5` | Card headers, toolbar |
| `--rule` | `#d5cfb6` | Outlines, dividers |
| `--code-bg` | `#eee8d5` | Inline + block code |

### Text

| Token | Hex | Use |
| --- | --- | --- |
| `--fg` | `#073642` | Body |
| `--strong` | `#002b36` | Bold, headings |
| `--em` | `#93a1a1` | Italic, placeholders |
| `--muted` | `#93a1a1` | Metadata, captions |

### Accent

| Token | Hex | Use |
| --- | --- | --- |
| `--accent` | `#268bd2` | Links, primary button, active |
| `--accent-2` | `#2aa198` | Hover outline, blockquote rule |
| `--label-fg` | `#586e75` | Pill text, inline code |
| `--on-accent` | `#fdf6e3` | Text on primary button / badge |

### Semantic

| Token | Hex | Use |
| --- | --- | --- |
| `--success` | `#859900` | Approval, resolved |
| `--warning` | `#b58900` | Nitpick, caution |
| `--warn` | `#cb4b16` | Destructive, blocking |
| `--info` | `#6c71c4` | Question, neutral note |

## Typography

Body 15 / 1.55. Headings 28 → 20 → 16. Captions 13. Sans stack leads with `SF Pro Text`; mono stack leads with `SF Mono`.

| Role | Size / line-height / weight | Notes |
| --- | --- | --- |
| Display · h1 | 28 / 1.2 / 600 | letter-spacing −0.01em, `--strong` |
| Title · h2 | 20 / 1.3 / 600 | `--strong` |
| Heading · h3 | 16 / 1.4 / 600 | `--fg` |
| Body | 15 / 1.55 / 400 | Default prose |
| Caption | 13 / 1.5 / 400 | `--muted` — subtitle, table caption, secondary metadata |
| Code / mono | 13 / 1.4 | `--font-mono` |
| Eyebrow label | 11 / 1.4 / 600 | uppercase, letter-spacing 0.08em, `--muted` |

## Spacing scale

| Token | Value | Use |
| --- | --- | --- |
| `--sp-1` | 4px | Tight gap, icon offset |
| `--sp-2` | 6px | Inline button gap, label inset |
| `--sp-3` | 8px | Card header vertical, toolbar inner |
| `--sp-4` | 12px | Card body vertical, code padding |
| `--sp-5` | 16px | Card body horizontal, section margin |
| `--sp-6` | 20px | Grid gap between columns |
| `--sp-7` | 24px | Page padding, aside inset |
| `--sp-8` | 32px | Section break |

## Radius scale

| Token | Value | Use |
| --- | --- | --- |
| `--r-0` | 3px | Inline code, skeleton lines |
| `--r-1` | 4px | Buttons, input, tabs (top corners) |
| `--r-2` | 6px | Cards, pre, comment article |
| `--r-3` | 8px | Toolbar, editor popover |
| `--r-4` | 10px | Pills, badges |

## Elevation

| Token | Value | Use |
| --- | --- | --- |
| `--shadow-md` | `0 4px 14px rgba(7, 54, 66, 0.12)` | Fixed toolbar |
| `--shadow-lg` | `0 6px 20px rgba(7, 54, 66, 0.18)` | Editor popover |

## Layout

The default page shape is a fluid **main** column on the left (left-aligned, max-width 920px) with an optional **aside** rail on the right (360px wide, sticky, on `--bg-2`). A 1px `--rule` divider sits at the right edge of main, whether or not an aside is present. When a page has no secondary content the aside is dropped — the main column extends naturally and the divider still anchors the content boundary.

| Value | Token | Note |
| --- | --- | --- |
| 920px | main max-width | Left-aligned, not centered; padding 24px 40px 80px |
| 360px | aside width | Sticky, full viewport height, padding 24px 22px |
| `--bg-2` | aside background | Visually separates the rail from main |
| `--rule` | main border-right | Divider at the content boundary |

### With aside

`grid-template-columns: minmax(0, 1fr) 360px` · main border-right.

### Without aside

`grid-template-columns: 1fr` · divider stays at the content boundary.

### Tabs

Section-level navigation that sticks to the top of main when scrolled (`position: sticky; top: 0`). The selected tab visually merges with the pane below by matching its bottom-border to `--bg-2` and nudging down 1px to cover the seam.

| Value | Token | Note |
| --- | --- | --- |
| sticky · 0 | position | Anchors to top of main when scrolled |
| 8px 14px | tab padding | Inner padding of each tab button |
| 4 4 0 0 | tab radius | `--r-1` on top corners only |
| `--bg-2` | active background | Active tab bg matches pane below to merge the seam |

## Core components

### Button

Primary, ghost, and danger variants share padding (`6px 12px`), `--r-1`, weight 600, font-size 13px.

```css
.btn {
  background: var(--accent);
  border: none;
  color: var(--on-accent);
  padding: 6px 12px;
  border-radius: var(--r-1);
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
}
.btn.ghost {
  background: transparent;
  color: var(--fg);
  border: 1px solid var(--rule);
  font-weight: 400;
}
.btn.danger { background: var(--warn); color: var(--strong); }
```

### Badge

Numeric or short label, pill-shaped, accent fill.

```css
.badge {
  display: inline-block;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 10px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: var(--r-4);
}
```

### Pill / label

Outlined chip used for tags. Variants tint border + text by semantic color; the fill stays on `--code-bg`.

```css
.pill {
  font-size: 11px;
  background: var(--code-bg);
  border: 1px solid var(--accent-2);
  color: var(--label-fg);
  padding: 1px 8px;
  border-radius: var(--r-4);
  display: inline-block;
}
.pill.success { border-color: var(--success); color: var(--success); }
.pill.warning { border-color: var(--warning); color: var(--warning); }
.pill.danger,
.pill.warn    { border-color: var(--warn);    color: var(--warn);    }
.pill.info    { border-color: var(--info);    color: var(--info);    }
```

### Tag

Subtle inline chip on a `--bg-2` surface with `--fg-2` text.

```css
.tag {
  display: inline-block;
  padding: 1px 7px;
  border-radius: var(--r-0);
  background: var(--bg-2);
  color: var(--fg-2);
  font-size: 12px;
  margin-right: 4px;
}
```

### Input

Full-width single-line and textarea share frame.

```css
.input {
  width: 100%;
  background: var(--bg);
  color: var(--fg);
  border: 1px solid var(--rule);
  border-radius: var(--r-1);
  padding: 8px 10px;
  font-family: inherit;
  font-size: 13px;
}
.input:focus { outline: none; border-color: var(--accent); }
.input::placeholder { color: var(--em); opacity: 1; }
textarea.input { resize: vertical; min-height: 64px; }
```

### Card (comment / article)

`--r-2` rounded container; header on `--bg-2`, body on `--bg`.

```css
.comment {
  border: 1px solid var(--rule);
  border-radius: var(--r-2);
  background: var(--bg);
  overflow: hidden;
}
.comment header {
  background: var(--bg-2);
  border-bottom: 1px solid var(--rule);
  padding: 8px 12px;
  font-size: 13px;
  color: var(--muted);
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.comment header .who { color: var(--strong); font-weight: 600; }
.comment .body { padding: 12px 16px; font-size: 15px; }
.comment .body blockquote {
  border-left: 3px solid var(--accent-2);
  background: color-mix(in srgb, var(--accent-2) 8%, transparent);
  margin: 12px 0 0;
  padding: 8px 12px;
  color: var(--fg);
}
```

### Callout

Left-rule accent block on `--bg-2`. Warn variant swaps the rule to `--warn`.

```css
.callout {
  border-left: 3px solid var(--accent);
  background: var(--bg-2);
  padding: 10px 14px;
  border-radius: 0 var(--r-1) var(--r-1) 0;
  margin: 14px 0;
  font-size: 14px;
}
.callout.warn { border-left-color: var(--warn); }
```

### Code

Inline code sits on a `--code-bg` panel with a `--rule` border; block `pre` reuses the same surface at `--r-1`.

```css
code {
  background: var(--code-bg);
  border: 1px solid var(--rule);
  padding: 1px 5px;
  border-radius: var(--r-0);
  color: var(--label-fg);
}
pre {
  background: var(--code-bg);
  border: 1px solid var(--rule);
  padding: 12px 14px;
  border-radius: var(--r-1);
  overflow-x: auto;
  line-height: 1.45;
  margin: 0;
}
```

### Table

Header row on `--bg-2` with `--fg-2` text; cells separated by `--rule` bottom borders.

```css
table { border-collapse: collapse; width: 100%; margin: 8px 0 12px; font-size: 13.5px; }
th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid var(--rule); vertical-align: top; }
th { color: var(--fg-2); font-weight: 600; background: var(--bg-2); }
```

## Interaction patterns

- **Hover (button-ghost / tab):** color shifts from `--muted` to `--fg`.
- **Hover (input wrapper / link primitive):** border-color goes to `--accent`.
- **Focus (input):** `outline: none; border-color: var(--accent)`. No outline ring — the border swap carries focus.
- **Selected (tab):** background matches the pane below (`--bg-2`), border-color `--rule`, position nudged `top: 1px` to cover the seam.
- **Active (link / primary):** filled with `--accent`, text in `--on-accent`.
- **Disabled:** not modeled with a state class — disabled controls fall back to native browser styling; avoid using disabled where a contextual message would communicate intent better.
- **Placeholder:** `--em` at full opacity (override the UA's faded default).
- **Selection / hover on a clickable option chip:** border switches to `--accent`; background tints to `color-mix(in srgb, var(--accent) 12%, var(--bg))`.
