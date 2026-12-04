# Snapshot restore and Preset File import load as Unsaved Changes, never straight into a slot

Restoring a Snapshot or importing a Preset File sends its settings to the Loaded Preset as Unsaved Changes, and the user decides whether to Save. It never writes a Preset slot directly. A Move shifts the slot numbers of every Preset between the two positions, and Moves made in Cortex Cloud are invisible to the editor. A slot number recorded earlier can therefore point at a different Preset now, and a direct write could overwrite the wrong one. Loading as Unsaved Changes also lets the user hear the result before keeping it.

## Consequences

- Snapshots record the Preset's name, slot and time for display only.
- FX Blocks that were off are recorded by Model only, because reading their parameters has crashed the pedal.
