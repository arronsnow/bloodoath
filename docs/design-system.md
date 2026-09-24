# Design system

Taken from `prototype/index.html`, which is the approved design. The React port
matches it; change one and change the other.

## Type

Both from Google Fonts:

- **Anybody** (variable, `wdth` 50–150, `wght` 300–900) — display
- **Geist** (`wght` 300–700) — body

Never use `-webkit-text-stroke` on Anybody: its glyphs have overlapping
contours and it produced a bad-looking "h".

## Tokens

Dark is the default; a light theme exists and the footer toggle cycles
auto → dark → light, persisted to `localStorage` under `bo-theme`. **The hero is
always dark**, regardless of theme.

| Token | Dark |
| --- | --- |
| `--bg` | `#0e0607` |
| `--bg-2` | `#160a0b` |
| `--text` | `#f4ede8` |
| `--muted` | `#a2918c` |
| `--faint` | `#6d5c58` |
| `--crimson` | `#e3263a` |
| `--crimson-2` | `#ff4d5e` |
| `--gold` | `#d6ad6e` |
| `--panel` | `rgba(255,240,235,.035)` |
| `--panel-2` | `rgba(255,240,235,.06)` |
| `--line` / `--line-2` | `rgba(255,230,222,.09)` / `.16` |

Radii: `--r-s` 10px, `--r-m` 18px, `--r-l` 28px. Buttons are pills.

## Hero

Layout, left and vertically centred: pill ("Forming now for World of Warcraft:
Forever") → lockup (Horde symbol + "Blood" / "Oath") → lede. Centred below that:
the CTAs "Take the oath" and "Join the Discord", then the four-cell countdown,
then the bold label "Until Forever launches · Nov 4" *under* the countdown.

- The Horde symbol is a CSS mask (`assets/brand/horde-mask.webp`) filled with a
  red gradient plus glow. "Blood" is bone white, "Oath" is solid `#ff4d5e`.
- Wordmark letters are per-character spans that animate from condensed to
  normal on load and widen (up to `wdth` 130) near the cursor.
- Rotating scenes: `orgrimmar` → `cliffs` → `tower` → `azeroth`, 9s each with a
  1.8s crossfade. Progress bars sit bottom-right and are clickable. Only the
  current and next clip are loaded. Everything pauses when the hero is
  offscreen.
- The video area is sized to the clips' widescreen aspect
  (`height: min(100%, 100vw / 2.35)`), spans full width, and fades into the mist
  on the left and bottom via CSS masks.
- Behind it all, the WebGL blood-mist shader. It does not change — see
  `reference/hero-mist-shader.js`.

## Sections below the hero

1. Status strip
2. Programs bento grid with cursor spotlight
3. "Road to 60" roadmap timeline
4. Recruiting board: 3×3 class cards, each listing its specs. Spec chips carry
   their own recruiting status — open specs tint with the class colour, limited
   go gold, closed are struck through. Filtering by role dims classes that
   cannot fill it and fades the specs within a card that do not, so a part-match
   still shows *which* spec is wanted. A class's roles are derived from its
   specs, so the filter and the chips cannot disagree.
5. News cards, followed by "Straight from Blizzard" — official forum posts,
   deliberately subordinate to the guild's own. See [blueposts.md](blueposts.md).
6. Three-step application wizard
7. FAQ accordion
8. Final CTA card with the `azeroth` clip as background
9. Footer

## Other UI

⌘K / Ctrl+K command palette, frosted sticky nav, mobile full-screen menu, and
`prefers-reduced-motion` respected everywhere (animations off, shader drawn as a
single frame, scene rotation replaced by one paused frame with the dots hidden).
