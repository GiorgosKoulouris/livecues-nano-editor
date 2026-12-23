---
name: LiveCues NanoEditor
description: An unofficial editor for the Neural DSP Nano Cortex
colors:
  chassis: '#191a17'
  bar: '#141512'
  display: '#0c0d0b'
  key: '#282a25'
  key-hover: '#343630'
  edge: '#3a3c34'
  line: '#2d2e29'
  active-wash: '#22241f'
  legend: '#dcdbcd'
  legend-dim: '#8d8c80'
  signal: '#ff6a1a'
  signal-ink: '#1c0b00'
  led-green: '#79e08a'
  led-red: '#ff4a3a'
  warn-amber: '#e0a030'
  warn-umber: '#5a3d0c'
  warn-edge: '#8a5d14'
  warn-cream: '#ffd48a'
  tint-overdrive: '#cf9a92'
  tint-utility: '#aaaea4'
  tint-wah: '#b0b87c'
  tint-compressor: '#84b9ad'
  tint-pitch: '#c99cc4'
  tint-eq: '#b59c7e'
  tint-modulation: '#aba3da'
  tint-delay-reverb: '#85abd6'
typography:
  display:
    fontFamily: "'IBM Plex Mono', ui-monospace, monospace"
    fontSize: '6rem'
    fontWeight: 500
    lineHeight: 1
    fontFeature: 'tnum'
  headline:
    fontFamily: "'IBM Plex Sans', system-ui, sans-serif"
    fontSize: '1.25rem'
    fontWeight: 600
  title:
    fontFamily: "'IBM Plex Sans', system-ui, sans-serif"
    fontSize: '1rem'
    fontWeight: 600
  body:
    fontFamily: "'IBM Plex Sans', system-ui, sans-serif"
    fontSize: '0.875rem'
    fontWeight: 500
    lineHeight: 1.5
  label:
    fontFamily: "'IBM Plex Sans', system-ui, sans-serif"
    fontSize: '0.72rem'
    fontWeight: 600
    letterSpacing: '0.12em'
  readout:
    fontFamily: "'IBM Plex Mono', ui-monospace, monospace"
    fontSize: '0.875rem'
    fontWeight: 400
    fontFeature: 'tnum'
rounded:
  none: '0px'
spacing:
  '1': '0.25rem'
  '2': '0.5rem'
  '3': '0.75rem'
  '4': '1rem'
  '6': '1.5rem'
components:
  key:
    backgroundColor: '{colors.key}'
    textColor: '{colors.legend}'
    typography: '{typography.label}'
    rounded: '{rounded.none}'
    padding: '0 1rem'
    height: '2.25rem'
  key-hover:
    backgroundColor: '{colors.key-hover}'
  key-pressed:
    backgroundColor: '{colors.legend}'
    textColor: '{colors.chassis}'
  key-lit:
    backgroundColor: '{colors.signal}'
    textColor: '{colors.signal-ink}'
  key-quiet:
    backgroundColor: '{colors.bar}'
    textColor: '{colors.legend}'
  key-quiet-hover:
    backgroundColor: '{colors.active-wash}'
  key-sunk:
    backgroundColor: '{colors.chassis}'
    textColor: '{colors.legend}'
  key-danger:
    backgroundColor: '{colors.warn-umber}'
    textColor: '{colors.warn-cream}'
  dialog:
    backgroundColor: '{colors.chassis}'
    textColor: '{colors.legend}'
    padding: '1.5rem'
    width: '28rem'
  text-field:
    backgroundColor: '{colors.display}'
    textColor: '{colors.legend}'
    typography: '{typography.body}'
    padding: '0.5rem 0.75rem'
  preset-row-current:
    backgroundColor: '{colors.active-wash}'
    textColor: '{colors.legend}'
    padding: '0.25rem 0.75rem'
  warning-panel:
    backgroundColor: '{colors.warn-umber}'
    textColor: '{colors.warn-cream}'
    padding: '0.75rem 1rem'
---

# Design System: LiveCues NanoEditor

## Overview

**Creative North Star: "The Silkscreen Desk"**

A matte, dark piece of hardware with its labels printed on it. NanoEditor shares this system with the other LiveCues apps. Surfaces are flat, corners are square, legends are small tracked capitals, and values read out in a monospaced face. Colour is spent on state: what is on, what is selected, what is dangerous.

The look is flat, plain and hardware-like, with no gloss and no decoration. Controls are tactile and unadorned: a key visibly inverts, sinks or lights, without bevels or shadows. NanoEditor adds two things to the suite: a machined knob ([ADR 0001](docs/adr/0001-knobs-despite-the-suite-design-system.md), made machined by [ADR 0005](docs/adr/0005-machined-knob-supersedes-flat.md)) and muted Category tints ([ADR 0002](docs/adr/0002-no-pedal-photos-own-category-tints.md)).

**Key Characteristics:**

- Dark only.
- Flat, square and borderless by default, with an 8px top-right chamfer on keys. The knob alone has depth.
- One Signal Orange accent, used sparingly.
- State shown by a drawn shape plus an uppercase word.
- IBM Plex Sans for labels, IBM Plex Mono for values.

## Colors

Olive-black neutrals with a warm off-white legend, one orange accent and a small set of state colours. The tokens live in `src/ui/tokens.css`, the only file that holds hex colours.

### Primary

- **Signal** (`signal`): the lit key, the keyboard focus ring, the 3px selection line, a knob while dragged, and "NanoEditor" in the lockup.
- **Signal Ink** (`signal-ink`): text and focus ring on a Signal face.

### Secondary

State colours:

- **LED Green** (`led-green`): on, connected.
- **LED Red** (`led-red`): off, and the outline of a sunk key.
- **Warn Amber** (`warn-amber`): caution chips such as DEMO.
- **Warn Umber, Edge and Cream** (`warn-umber`, `warn-edge`, `warn-cream`): warning panels, notice borders, destructive keys and problem text.

### Tertiary

Eight Category tints (`tint-*`): Overdrive, Utility, Wah/Filter, Compressor, Pitch, EQ, Modulation and Delay/Reverb. They appear only as a 3px stripe and a 12px glyph.

### Neutral

- **Chassis** (`chassis`): the page and dialog ground.
- **Bar** (`bar`): top bar, sidebar, footer, menus and quiet keys.
- **Display** (`display`): knob track, text fields, tuner scale, log. Anything that reads like a screen.
- **Key / Key Hover** (`key`, `key-hover`): key faces and highlighted list items.
- **Edge / Line** (`edge`, `line`): borders of floating and display surfaces; dividers between regions.
- **Active Wash** (`active-wash`): the hovered or current row.
- **Legend / Legend Dim** (`legend`, `legend-dim`): text; printed labels and secondary text.

### Named Rules

**The One Lit Key Rule.** Signal Orange appears on at most one lit key per view, besides the focus ring, the selection and the 3px line.

**The State Shape Rule.** LED colours mean state only, and always come with a drawn shape and an uppercase word.

**The Tint Is Not A Face Rule.** A Category tint never fills a surface. It stays distinct from Signal, the LED colours and the other tints, and passes AA on chassis, key and key hover (checked by `config/designRules.test.ts`).

**The Key Face Rule.** Legend Dim is 4.3:1 on a key face, below AA. Text on a key or a highlighted item uses Legend.

## Typography

**Body Font:** IBM Plex Sans (system-ui, sans-serif), weights 500, 600 and 700 self-hosted
**Mono Font:** IBM Plex Mono (ui-monospace, monospace), weights 400 and 500 self-hosted

**Character:** an engineering pair. Sans names things; mono reports numbers.

### Hierarchy

- **Display** (mono 500, 6rem, line height 1): the Tuner's note name only.
- **Headline** (600, 1.25rem): the lockup.
- **Title** (600, 1rem): dialog titles, Help section headings and the landing page's description of the editor.
- **Body** (500, 0.875rem, 1.5): all running text and Preset names.
- **Label** (600, 0.72rem, 0.12em, uppercase): keys, legends, state chips and panel headings. Printed legends are Legend Dim.
- **Readout** (mono, tabular figures): every value, slot number and time.

### Named Rules

**The Readout Rule.** Every value is set in Plex Mono with tabular figures, so it does not shift as it changes.

**The As-Written Rule.** Names the user or the pedal supplies (Presets, Models) keep their own case, even on a key.

## Layout

The editor fills the viewport: a top bar, a sidebar of `clamp(18rem, 22vw, 26rem)` beside a scrolling main area, and a thin footer. The sidebar holds the Preset list (each name on one line, cut off with an ellipsis and in full on hover), the Footswitch Slots and the Preset keys. The main area holds the Signal Chain, nine equal columns of at least 6rem, above the panel for the selected stage. The stage panel has a header strip (on/off, Model or Slot, Bypass) over a centred parameter area of 9rem cells, legend on top, rows top-aligned. The fixed stages are laid out by hand in clusters, a ruled and optionally named group of cells, as the FX Models' Parameter Groups are: the Gate and Capture are one large knob; the Amp is Gain (large), Tone (Bass, Mid, Treble) and Level (large); the Cab/IR is Placement (Mic, Position), Filter (High Pass, Low Pass) and Level (large) last. Clusters wrap and stack as the window narrows, and a small knob is 5.5rem wide (a large one 7.5rem). The Tuner and Tempo take over the panel area.

The landing page is one centred column of 40rem, in three zones (pitch, start, small print) parted by 1px Line dividers, with the Prerequisites list beside the keys in the start zone and a small note under Try the Demo. Its footer follows the zones, outside `main`. Help is one column of 44rem.

Spacing uses five steps: 0.25, 0.5, 0.75, 1 and 1.5rem. Regions are separated by 1px Line dividers and surface tone. Desktop only, with no mobile or tablet layout. Where the window is narrower than the editor (1196px), the landing page offers no way in and asks for a computer. `EDITOR_MIN_WIDTH` in `src/pages/landing/situation.ts` is the narrowest width at which the whole Signal Chain shows: change it with any change to the sidebar width or the chain.

## Elevation & Depth

Flat, but for the knob cap (ADR 0005). There are no other shadows or gradients. Depth comes from surface tone: Display sits below Chassis, Bar frames it, Key stands on it. Floating surfaces are marked by a 1px Edge border; a dialog also dims the page with Display at 75%.

The one glow is a lit LED's 6px halo. The knob cap's soft shadow is a cast shadow, not a glow.

### Named Rules

**The Only Glow Rule.** If something other than a lit LED or a knob cap casts light or shadow, it is wrong.

## Shapes

Radius is 0 everywhere, set globally. Keys carry an 8px top-right chamfer made with `clip-path`, which also names the app icon: a chamfered chassis square with a flat orange knob. Selection is a 3px Signal line: under a stage, left of a Preset row, under a chosen dropdown item. State shapes are disc, ring, square and triangle.

## Components

### Keys

Tactile and unadorned: 2.25rem minimum height, 1rem side padding, chamfered, uppercase label type, a 2px transparent border so states do not shift layout.

- **Normal:** Key face; Key Hover on hover.
- **Lit:** Signal face, Signal Ink text. The primary action.
- **Quiet:** Bar face. **Ghost:** transparent. Both wash with Active Wash on hover.
- **Sunk:** Chassis face with a 2px LED Red border. A switch that is off.
- **Danger:** Warn Umber face, Warn Edge border, Warn Cream text.
- **Pressed or held on:** inverts to a Legend face with Chassis text.
- **Disabled:** 40% opacity.
- **Experimental:** a boxed mono "EXP" mark inside the key.

### Knobs

The only control for continuous values, in two sizes: large (6rem dial) for the main Parameter of a fixed stage, small (4rem) elsewhere. A flat 270 degree scale ring in Display with a 1px Edge and a 4px value arc, round a machined cap: a knurled ridge ring, an edge lit from above, a gradient top and a soft cast shadow, coloured by the `--cap-*` tokens. A 2px pointer on the cap and the arc are Legend, both Signal while dragged. The legend sits above, the mono value and unit below. Bipolar values draw the arc from zero. Drag vertically (Shift for fine), use the wheel or arrow, Page and Home/End keys, double-click to type, or Ctrl+click (Cmd+click) to go back to the saved value.

### State Chips

A 10px drawn shape and an uppercase word. Only the shape takes the tone; a lit one adds the halo.

### Notices

A caution on a page, such as an unsupported browser: a 1px Warn Edge border round a state chip (an amber triangle and an uppercase word) and body text.

### Dropdowns

A key as trigger with a down triangle, at least 10rem wide. The list is Bar with an Edge border; the highlighted item is Key Hover; the chosen item has a 3px Signal underline.

### Model Picker

The FX Block's Model key swaps the panel's controls for a grid of the Models that FX Block can hold; the Signal Chain stays in view. One column per Role (Drive, Dynamics, Tone, Pitch, Modulation, Time; Drive twice as wide, a Role with no Models left out), under each the pedal's Category headings with glyph, tint and Model count. A tile is a Key face with the Category's 3px tint stripe at its left; the current Model has a 3px Signal underline. A filter field is focused on open; the arrow keys move a 1px Legend outline through the tiles, Enter picks. A pick applies at once and returns to the Model's controls; Back to Controls or Esc returns with no change.

### Inputs / Fields

Display ground, 1px Edge, Legend text. The knob's type-in field has no border and a 1px focus ring so the digits stay visible. Problems are listed in Warn Cream.

### Dialogs

Centred on Chassis with a 1px Edge, 28rem wide (56rem when wide), 1.5rem padding. Actions sit at the right: Cancel quiet, destructive danger, the safe primary lit. The slot picker is wide: a filter field and Bypass above the slot grid and the Library, with Cancel and Done (lit) at the right.

### Navigation

The top bar holds the lockup, the Tuner and Tempo keys, state chips, Help and a menu. Links are underlined Legend; the lockup that leads home from the editor and Help is not underlined. Above the Preset list, a line on Bar holds the drag hint and, at its right, the PC key (a normal Key, pressed while on); it stays in view while the rows scroll. Preset rows are full-width: mono slot number, then name; the current row has Active Wash and a 3px Signal left line. While the PC key is on, each row ends, before its menu key, with its Program Change number (`PC 0` to `PC 63`) in the mono Readout style, Legend Dim, right-aligned; the number stays whole and the name gives way.

### Signal Chain

One chamfered key per stage in signal order, with its name, Model, and state chip. FX Blocks carry a 3px Category stripe at the left. The selected stage has a 3px Signal underline.

### Focus

A 2px Signal outline at -4px, for keyboard focus only. On a lit key it is Signal Ink; in dropdown and menu items the offset is -2px. Around a text link, the lockup link among them, the offset is 2px, so that the ring does not cross the letters; a link with a key face keeps -4px. On the landing page, a link to another site carries a drawn arrow.

## Do's and Don'ts

### Do:

- **Do** take colours from the tokens in `src/ui/tokens.css`.
- **Do** pair every state colour with a drawn shape and an uppercase word.
- **Do** set values in Plex Mono with tabular figures.
- **Do** use Legend, not Legend Dim, for text on a key face.
- **Do** keep keyboard focus visible and meet WCAG 2.2 AA.

### Don't:

- **Don't** round corners, or add shadows, gradients, gloss or bevels anywhere but the knob cap.
- **Don't** put Signal Orange on more than one lit key in a view.
- **Don't** fill a surface with a Category tint.
- **Don't** use pedal photos, Neural DSP logos, trade dress or category colours.
- **Don't** add a light theme.
