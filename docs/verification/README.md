# Pedal verification

How an Experimental Action becomes an ordinary one. Terms are those of [GLOSSARY.md](../../GLOSSARY.md).

## Rules

- **Who decides.** Only a run on the maintainer's pedal promotes an action. Reports from others are supporting evidence.
- **Pass.** Every case of the action gives the expected result in one run: in the editor, on the pedal, and after the pedal was switched off and on. One wrong result keeps the action experimental until it is fixed and all its cases are run again.
- **Firmware.** A pass on one supported firmware promotes the action on all of them. The result names the firmware tested, and what evidence there is for the others.
- **No undo is not a fail.** Copy, and Delete of a Preset that is not loaded, cannot be undone. Their dialogs say so, and that is enough.

## Files

- [checklist.md](checklist.md): the steps of a run.
- [result-template.md](result-template.md): copy it to `results/YYYY-MM-DD.md` for each run.

Results hold no serial number, and no names other than those of the test Presets. Full logs and Preset Files contain both, so they stay out of the repository.

## Promoting an action

Once its result is written:

1. Remove it from the set in `src/pages/editor/experimental.ts`, and from the list in `experimental.test.tsx`.
2. Correct any text in Help or in the README that still calls it experimental. The list in Help follows the set, and the switch and its texts disappear once the set is empty.
3. Where the pedal behaved differently from the Demo Device, correct the Demo Device.
4. Add a line under `[Unreleased]` in `CHANGELOG.md`.

## Status

| Action | Status | Result |
| --- | --- | --- |
| Copy | Verified | [2026-12-23](results/2026-12-23.md) |
| Delete | Verified | [2026-12-23](results/2026-12-23.md) |
| Footswitch Slot assignment | Verified | [2026-12-23](results/2026-12-23.md) |
| Move | Verified | [2026-12-23](results/2026-12-23.md) |
| Preset File import | Verified | [2026-12-23](results/2026-12-23.md) |
| Swap | Verified | [2026-12-23](results/2026-12-23.md) |
| Snapshot restore | Verified | [2026-12-23](results/2026-12-23.md) |
