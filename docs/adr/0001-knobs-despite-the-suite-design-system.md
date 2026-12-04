# Knobs for every continuous parameter, despite the suite design system

The LiveCues "Silkscreen Desk" design system uses flat faders for continuous values and explicitly rejects knobs. NanoEditor nonetheless uses a new flat, unshaded knob for every continuous parameter (Amp, FX Block parameters, Gate Reduction, Capture Volume, Cab/IR Level and filters), because an editor for a pedal should feel like the pedal. Everything else about the knob follows the suite: Silkscreen tokens, no gloss, a monospaced value readout, and Signal Orange only while dragging.

## Considered Options

- **Faders everywhere**: the most consistent with the suite, rejected because the editor felt less like the hardware.
- **Knobs for the Amp only**: rejected in favour of one control language across the whole editor.
