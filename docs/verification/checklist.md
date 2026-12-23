# Pedal verification checklist

Read the [rules](README.md) first. Run the groups in order. They can be on different days: the setup stays on the pedal until [Put everything back](#put-everything-back).

**Keep Preset writes inside slots 57–64.** Before each Move, Swap, Copy or Delete, check that both slots are in that range.

For every case, note **ok** or what happened instead, in the editor and on the pedal. Stop the group if a Preset outside 57–64 changes.

**Save the log** where a step says so: menu, "Copy log", then paste it into a text file named after the step. Reloading the page loses the log.

**Power cycle** means: save the log, switch the pedal off and on, connect again.

## Setup

1. Back up the pedal in Cortex Cloud, then disconnect Cortex Cloud.
2. Open the published editor in Chrome or Edge and connect. Note the firmware, the editor version (page footer), the browser and the operating system.
3. Load each Preset in 57–64 and press Export. If asked to switch on FX Blocks to read them, agree. Going on to the next Preset, choose Discard. Keep the eight files.
4. Write down the names in slots 56–64, and what A1, B1, A2 and B2 hold.
5. Choose one Cab Slot that holds a factory cab, for group 3. Write down its number, cab, mic and position.
6. If the action to test is experimental, turn on "Experimental actions" in the menu.

### Fill the test range

Load each slot, set the Amp's Gain, Save, then Rename. Gain is the fingerprint that shows which sound a slot really holds.

| Slot | 57 | 58 | 59 | 60 | 61 | 62 | 63 | 64 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Name | Test A | Test B | Test C | Test D | Test E | Test F | Test G | Test H |
| Gain | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |

## Group 0: baseline

The other groups rely on these. If one fails, stop.

| Case | Do | Expect |
| --- | --- | --- |
| B1 Load | Load 57, then 64 | The pedal changes Preset each time. Gain shows 1, then 8 |
| B2 Save | Power cycle, then load each of 57–64 | Every Gain is as in the table |
| B3 Rename | Look at the names after that power cycle | The names are as in the table, in the editor and on the pedal. Slot 56 is unchanged |
| B4 Program Change | From a MIDI controller or DAW, on the pedal's MIDI channel, send PC 0, then 1, then 63 (a DAW that counts from 1: 1, 2, 64) | The pedal loads the Presets in slots 01, 02 and 64, and the editor follows. Choose Discard if asked on the pedal; save nothing |

Save the log.

## Group 1: Footswitch Slots, Copy, Delete

Starts from the filled test range.

| Case | Do | Expect |
| --- | --- | --- |
| F1 Assign | Assign A1 to 57, B1 to 58, A2 to 59 and B2 to 60 | The strip shows them. If the Loaded Preset is then on no Footswitch Slot, the pedal loads the Preset just assigned; otherwise the Loaded Preset does not change |
| F2 Press | Press each footswitch on the pedal | It loads Test A, B, C and D. The editor follows |
| F3 Unsaved Changes | Load 57, set Gain to 9, assign A1 to 61. Choose Discard when asked | A1 holds Test E. Test A is now on no Footswitch Slot, so the pedal loads Test E, with Gain 5 and no asterisk. Load 57: Gain is 1 |
| F4 Assign back | Assign A1 to 57 | A1 holds Test A |

Save the log.

| Case | Do | Expect |
| --- | --- | --- |
| C1 Plain | Load 57. In the menu of 64, "Copy current sound here", named "Copy One" | 64 is Copy One, loaded, Gain 1. 57 is still Test A, Gain 1 |
| C2 Unsaved Changes | Load 58, set Gain to 9, Copy to 63 as "Copy Two" | 63 is Copy Two, loaded, Gain 9, no asterisk. Load 58: Gain is 2 |
| C3 Onto a Footswitch Slot | Load 57, Copy to 60 as "Copy Three", load 57, press the B2 footswitch | B2 shows Copy Three. The footswitch loads it, with Gain 1 |

Save the log.

| Case | Do | Expect |
| --- | --- | --- |
| D1 Another Preset | Load 57, Delete 62 | The dialog says it can't be restored. 62 is empty; 63 and 64 do not shift. Test A stays loaded |
| D2 Loaded Preset | Load 61, Delete 61 | The dialog says a Snapshot is taken first. Snapshots lists Test E. 61 is empty |
| D3 On a Footswitch Slot | Load 57, Delete 59, press the A2 footswitch | A2 still shows 59, now Unnamed. The footswitch loads that empty Preset |

Power cycle, then load each slot and press each footswitch. Expect:

| Slot | 57 | 58 | 59 | 60 | 61 | 62 | 63 | 64 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Name | Test A | Test B | empty | Copy Three | empty | empty | Copy Two | Copy One |
| Gain | 1 | 2 | record | 1 | record | record | 9 | 1 |

Slot 56 is unchanged. Record how the pedal and the editor name an empty slot.

## Group 2: Move and Swap

[Fill the test range](#fill-the-test-range) again, and assign A1 to 57, B1 to 58, A2 to 59 and B2 to 60.

The order after each case is written as letters, slot 57 first. After each case, record what the four Footswitch Slots show. They follow the Preset (seen on 2.3.0).

| Case | Do | Expect |
| --- | --- | --- |
| M1 Neighbours | Load 64. Drag 57 onto 58 | B A C D E F G H |
| M2 Down | Drag 57 onto 64 | A C D E F G H B. Test H is still loaded, now in 63 |
| M3 Up | Drag 64 onto 57 | B A C D E F G H. Test H is still loaded, now in 64 |
| M4 Loaded Preset | Load 61 (Test E). Drag it onto 59 | B A E C D F G H. Test E is still loaded, Gain 5 |
| M5 Unsaved Changes | Set Gain to 9. Drag 64 onto 60. Choose Discard when asked | B A E H C D F G. Test E is loaded, Gain 5, no asterisk |

Press each footswitch: it loads the Preset the strip shows. Save the log.

| Case | Do | Expect |
| --- | --- | --- |
| S1 Neighbours (one Move) | Swap 57 with 58 | A B E H C D F G |
| S2 Downwards | In the menu of 59, Swap with 63 | A B F H C D E G |
| S3 Upwards | In the menu of 64, Swap with 60 | A B F G C D E H |
| S4 Loaded Preset | Load 61 (Test C). Swap it with 57 | C B F G A D E H. Test C is still loaded, Gain 3 |

Power cycle, then load each slot and press each footswitch. Expect:

| Slot | 57 | 58 | 59 | 60 | 61 | 62 | 63 | 64 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Name | Test C | Test B | Test F | Test G | Test A | Test D | Test E | Test H |
| Gain | 3 | 2 | 6 | 7 | 1 | 4 | 5 | 8 |

A1 is now 61, B1 58, A2 57 and B2 62. Slot 56 is unchanged.

A Swap whose second Move fails cannot be brought about reliably on a pedal. It is tested on the Demo Device only.

## Group 3: Snapshot restore and Preset File import

Uses slots 57 and 58, whatever they hold by then, and the Cab Slot written down in the setup.

### Prepare

1. Load 57. Give it settings that are easy to recognise: Gate on with a reduction, a Capture Slot and Capture Volume, all five Amp knobs, the chosen Cab Slot with Level, High Pass and Low Pass, and a Model with changed Parameters in at least three FX Blocks.
2. Switch one of those FX Blocks off, after changing its Parameters.
3. Save. Export, agreeing to read the FX Block that is off. Name the file `reference.nanopreset.json`.
4. Load 58, choosing Discard, then load 57 again.

### Snapshot restore

| Case | Do | Expect |
| --- | --- | --- |
| R1 Same Preset | In 57, change a knob in every stage and the Model of an FX Block that is on. Save. Open Snapshots and Restore the newest | Every stage is back as prepared, in the editor and by ear. An asterisk shows Unsaved Changes |
| R2 Kept by a Save | Save, power cycle, load 57, Export as `restored.nanopreset.json`, agreeing to read the FX Block that is off | The file matches the reference |
| R3 Another Preset | Load 58, choosing Discard. Restore the same Snapshot. Then load 57, choosing Discard, and load 58 | 58 sounded like 57 after the restore. Loaded again, it has its own settings: nothing was saved |

Save the log after R1 and after R3.

R1 must not touch the Parameters of the FX Block that is off: a Snapshot holds only its Model.

### Preset File import

| Case | Do | Expect |
| --- | --- | --- |
| I1 Same Preset | Load 57, change a knob in every stage, Import `reference.nanopreset.json` | Every stage is back as prepared, with an asterisk |
| I2 Another Preset | Load 58, choosing Discard. Import the reference. Save, power cycle, load 58, Export as `imported.nanopreset.json`, agreeing to read the FX Block that is off | The file matches the reference, except for the Preset's name. The FX Block that was off is still off |
| I3 Mic declined | Load 57. Change the mic of the Cab Slot. Import the reference and choose Keep when asked about the Cab Slot | The new mic stays. The import says so. Everything else is applied |
| I4 Mic accepted | Import the reference again and choose Load | The mic is back as prepared. Record the mic of 58, which used the same Cab Slot: on 2.3.0 other Presets kept the old one |
| I5 Other Capture name | In a copy of the reference, change `name` under `capture` to "Something else". Import the copy into 57 | The import warns that the Capture Slot holds something else. The settings are applied |

Save the log after I1 and after I5.

Two files match when all but `exported` and the Preset's own `name` is equal. Record any value that differs by a rounding step.

## Put everything back

1. Restore slots 57–64 from the Cortex Cloud backup. If import passed, the eight files from the setup can be used instead: load the slot, Import, Save, Rename.
2. Assign A1, B1, A2 and B2 as written down.
3. Set the Cab Slot's cab, mic and position as written down.
4. Compare the names in 56–64 with those written down.
