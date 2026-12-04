# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Guitarists who own a Neural DSP Nano Cortex and use desktop Chrome or Edge. They use the editor in two situations:

- At home or in the studio: at a desk, guitar in hand, shaping and organising sounds.
- At rehearsal or a gig: quick fixes on a laptop at soundcheck, where speed and readability at a distance matter.

Visitors without a pedal, or with another browser, can look around through the Demo Device, in a window wide enough for the editor.

## Product Purpose

LiveCues NanoEditor is an unofficial, browser-based editor for the Nano Cortex. It edits the pedal's sounds live over Web Bluetooth, standing in for Cortex Cloud. Success means a guitarist can change and manage Presets on the pedal without losing a sound they meant to keep.

## Positioning

Big-screen editing: the whole Signal Chain and all 64 Presets on a computer screen, which a phone app can't give.

## Operating Context

- The pedal accepts one Bluetooth client at a time, so Cortex Cloud must be disconnected first.
- Changes are sent to the pedal as they are made. Knob turns, block switches and Preset changes made on the pedal show up in the editor as they happen.
- Unsaved Changes are lost when another Preset is loaded or the pedal is switched off.
- Users are asked to back up their Presets in Cortex Cloud first.
- Firmware 2.2.1 and 2.3.x are supported; other versions show a warning.

## Capabilities and Constraints

- Three pages: landing, editor and help. A static, installable PWA that works offline once loaded.
- Desktop Chrome and Edge only. No mobile or tablet layout.
- Writes not yet verified on the maintainer's pedal ship as Experimental Actions, off by default.
- Parameters of an FX Block that is off are never read, because reading them has crashed the pedal.
- English only; every UI string lives in one strings module.
- No analytics, cookies or external requests at run time. Fonts are self-hosted. Preset Files and Snapshots stay on the user's computer.
- MIT licence. The protocol is ported from community work, which must be credited.
- Domain terms are defined in `GLOSSARY.md` and are binding for copy. Full v1 behaviour is in `.scratch/nano-editor/spec.md`; decisions are in `docs/adr/`.

## Brand Commitments

- Name: **LiveCues NanoEditor**, part of the LiveCues family of apps. Tagline: "An unofficial editor for the Neural DSP Nano Cortex".
- Design system: the LiveCues "Silkscreen Desk" system, followed exactly. NanoEditor adds only the knob (ADR 0001) and the Category tints (ADR 0002).
- The pedal's name only describes what the editor works with. No Neural DSP logos, trade dress or category colours, and no pedal photos.
- The disclaimer "Unofficial. Not affiliated with or endorsed by Neural DSP."
- Voice: plain short sentences in the second person, no marketing claims.

## Evidence on Hand

- The working app and its Demo Device, with hand-made example Presets (`src/demo/`).
- App icons (`public/icons/`) and self-hosted IBM Plex fonts with their licence (`public/fonts/`).
- Credits to choldy, DrD85 and AJs-Creations (`public/THIRD_PARTY_NOTICES.md`).
- There are no testimonials, user numbers, press or benchmarks. Do not invent any.

## Product Principles

1. Never lose a sound by surprise: guard, snapshot or say plainly that something can't be undone.
2. Show the truth of the pedal: reflect its live state, and say when something is unknown, unread or unverified.
3. Use the big screen: keep the Signal Chain and the Preset list in view.
4. Hold up at a gig as well as at a desk: fast to act on and readable at a distance.
5. Stay unofficial, private and self-contained.

## Accessibility & Inclusion

WCAG 2.2 AA, including full keyboard use. State is always shown by a drawn shape plus a word, never colour alone.
