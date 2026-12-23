# Changelog

All notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.1] - 2026-12-23

### Added

- A “PC” key above the Preset list shows the MIDI Program Change number that loads each slot, 0 to 63. The browser remembers the choice, and Help explains how to use the numbers.

### Changed

- Copy, Move, Swap, Delete, Footswitch Slot assignment, Preset File import and Snapshot restore are no longer Experimental Actions: they were tested on a Nano Cortex with firmware 2.3.0 and are always available. With none left, the “Experimental actions” switch and the texts about it are gone.
- Help says that assigning a Footswitch Slot can load the assigned Preset: the pedal does so when the Loaded Preset is then on no Footswitch Slot. The Demo Device now does the same.

### Fixed

- The question before a Cab Slot's mic is changed, and Help, no longer say that this changes every Preset that uses the slot. On firmware 2.3.0 other Presets were seen to keep the mic they had.

## [0.1.0] - 2026-12-06

### Changed

- The Gate, Capture, Amp and Cab/IR panels each have their own layout. Gate Reduction and Capture Volume use the large knob. The Amp is Gain (large), a Tone cluster (Bass, Mid, Treble) and Level (large). The Cab/IR is a Placement cluster (Mic, Position), a Filter cluster (High Pass, Low Pass) and Level (large) last, so Tab now visits Level after Low Pass.
- An FX Model's Parameters are laid out by rule: switches and choice lists in a row above the knobs, knobs in balanced centred rows of at most 5 (5 knobs show as 3 + 2), and Mix, Level, Volume, Output, Blend and Boost last. Thirteen Models show their Parameters in labelled Parameter Groups (Dual Delay has 7), Output last. In a narrower window the rows rebalance and the groups stack, and the area never scrolls sideways. Tab follows the reading order.
- Each stage panel now has a header strip (on/off, Model, Capture or Cab Slot, Bypass, and the notes) above a centred parameter area. Every Parameter sits in a cell of the same width, with its legend on top, so legends line up along one line in each row. The Amp panel has no strip.
- The knob has a new machined look: a knurled cap with a lit upper edge and a soft shadow, inside a flat scale ring. It comes in a large and a small size; behaviour is unchanged.
- An FX Block's Model is chosen from a grid that takes the place of its controls, arranged by Role (Drive, Dynamics, Tone, Pitch, Modulation, Time) and Category. A filter field narrows it, the arrow keys move through it and Enter picks.
- A Capture Slot or Cab Slot is chosen in a wide dialog that holds its slots (Capture: 5 banks; Cab/IR: 5 slots) and the Library, with a filter field and Bypass. A slot plays as soon as it is picked; Done keeps it, and Cancel or Esc puts back the slot, or bypass, that was active. A Library entry closes the dialog and goes on to the Library load dialog.
- The Preset sidebar widens with the window, from 18rem to 26rem. A long Preset name stays on one line, ends in an ellipsis and shows in full on hover.
- The editor now needs a window at least 1196px wide, up from 1148px.

### Fixed

- An export no longer goes ahead if you load a different Preset while it asks about FX Blocks that are off. It stops with an error.

## [0.0.0] - 2026-12-04

### Added

- A security policy, with private reporting of vulnerabilities.
- A landing page: open the editor or try the Demo, with an explanation where the browser has no Web Bluetooth, a reminder to back up your Presets first, credits and links to the other LiveCues apps.
- Connect to your Nano Cortex over Bluetooth from Chrome or Edge on desktop.
- Try the editor without a Nano Cortex, using the Demo Device.
- See all your Presets and load one.
- See the Signal Chain of the Loaded Preset, with each stage's on or off state and Model.
- Turn the Gate on or off and set its reduction.
- Choose a Capture Slot, bypass the Capture and set Capture Volume.
- Set the Amp's Gain, Bass, Mid, Treble and Level.
- Switch FX Blocks on and off, choose their Models by Category and set each Model's parameters.
- Choose a Cab Slot, bypass the Cab/IR, set its Level, High Pass and Low Pass, and pick the mic and position of a factory cab.
- Load a Capture or Cab/IR from the Library into a slot, with a warning that this changes the slot for every Preset that uses it.
- A warning before loading another Preset would discard Unsaved Changes.
- Save the Loaded Preset, also from that warning.
- Rename the Loaded Preset, with a message for each name rule broken.
- A warning when your Nano Cortex runs firmware the editor has not been tested with.
- An "Experimental actions" switch in the menu, off until you turn it on, with a warning the first time to back up in Cortex Cloud.
- Export the Loaded Preset to a Preset File (.nanopreset.json), with the choice to briefly switch on FX Blocks that are off, to read them.
- Before each Save the editor keeps a Snapshot of the stored Preset in your browser, the latest 10 for each pedal; a Save that cannot have one asks first.
- A "Snapshots" list in the menu, to export a Snapshot as a Preset File or restore it as Unsaved Changes (experimental).
- Import a Preset File into the Loaded Preset as Unsaved Changes (experimental), with warnings where your Nano Cortex differs from the file.
- Copy the current sound to another slot, Move Presets by dragging, Swap two Presets and Delete a Preset from the Preset list (experimental). Deleting the Loaded Preset keeps a Snapshot first.
- See which Preset each Footswitch Slot (A1, B1, A2, B2) holds under the Preset list, and assign a Preset to one (experimental).
- A Tuner key in the top bar, also following the Tuner switched on with a footswitch: note, ±50 cent needle, reference A4 from 400 to 480 Hz and output mute.
- A Tempo key in the top bar: set the Tempo with a knob, by typing or by tapping, for the Preset or globally; on firmware 2.3 and later, also the Metronome (on or off, volume, time signature, note and sound), which the editor remembers in your browser.
- "Copy log" in the menu, which copies the log of what passed between the editor and your Nano Cortex, or downloads it as nanoeditor-log.txt.
- "Report a problem" in the menu: look through the log, then copy it and open a prefilled new issue on GitHub. Nothing is sent by itself.
- A help page with a section for each part of the editor; the editor's Help link opens the section for what is on screen.
- The version in the footer of every page.
- Install the editor as an app, with its own icon, and use the site with no network once it has loaded.
- An "Update ready" chip with a Reload key when a new release has downloaded; nothing reloads by itself, and a connected pedal is confirmed first.
- The landing page lists the Prerequisites for connecting, notes under Try the Demo that no pedal is needed, and links to Help.
- The landing page's footer links to the source code, the licence and the issue tracker.
- Ctrl+click or Cmd+click sets a knob back to the saved value of the Loaded Preset.
- Clicking LiveCues NanoEditor on Help, the editor or the Demo leads to the landing page. With a Nano Cortex connected or connecting, it asks first.

### Changed

- The backup reminder on the landing page comes before the keys and shows only where you can connect. The note on Experimental Actions is shorter, sits lower and links to Help.
- Experimental Actions are described as in beta, still under development, on the landing page, when you turn them on and in Help.
- The landing page says what the editor does, and sets apart that description, the ways to start and the small print.
- The credits on the landing page say what was contributed. Its links to other sites say that they open a new tab, and the third-party notices open in the same tab.
- On a screen too narrow for the editor (under 1148px), the landing page asks you to open it on a computer and shows its address, with no way into a clipped editor. The unsupported browser message now stands out as a notice.

### Fixed

- The focus ring of a text link goes around it, no longer through its text.
- A Save or Delete now waits until the settings for its Snapshot have been read, however long that takes. If some could not be read, it names them and asks first, and the Snapshots list and a restore say what the Snapshot lacks.
- An FX Block whose settings could not be read in one Preset is given its full retries again in the next Preset loaded.
