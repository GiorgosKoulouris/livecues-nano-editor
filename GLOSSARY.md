# LiveCues NanoEditor

An unofficial, browser-based editor for the Neural DSP Nano Cortex pedal. It edits the pedal's sounds live over Bluetooth instead of through the official Cortex Cloud app.

## Language

### The device

**Nano Cortex**:
The Neural DSP amp-modeling pedal that the editor controls.
_Avoid_: Nano, device (when the pedal is meant), NanoCortex

**Cortex Cloud**:
Neural DSP's official app for the **Nano Cortex**, which the editor stands in for when you edit live.
_Avoid_: official editor, the app

### Sound structure

**Preset**:
A complete stored sound on the **Nano Cortex**: one **Signal Chain** with all its settings, held in one of 64 **Preset** slots and identified by a name.
_Avoid_: patch, program, scene

**Program Change**:
The MIDI message that makes the **Nano Cortex** load a **Preset**; its number, 0 to 63, belongs to the **Preset** slot.
_Avoid_: MIDI note, program (for the **Preset**), CC

**Signal Chain**:
The fixed order of stages inside a **Preset**: Gate → Pre FX 1 → Pre FX 2 → **Capture** → Amp → **Cab/IR** → Post FX 1 → Post FX 2 → Post FX 3.
_Avoid_: rig, grid, chain (alone)

**Capture**:
A Neural Capture of a real amp, the core of a **Preset**'s tone; a **Preset** refers to one of the 25 **Capture Slots**.
_Avoid_: amp model, profile

**Cab/IR**:
A speaker-cabinet stage, either a factory cab (with mic and position settings) or a user impulse response; a **Preset** refers to one of the 5 **Cab Slots**.
_Avoid_: cabinet, IR (alone)

**FX Block**:
One of the five effect positions in the **Signal Chain** (Pre FX 1–2, Post FX 1–3), which holds one **Model** and can be on or off.
_Avoid_: pedal, effect slot, block (alone)

**Model**:
A specific effect type that an **FX Block** can hold, such as "Green 808" or "Tape" delay, belonging to one **Category**.
_Avoid_: effect, pedal, algorithm

**Parameter**:
One adjustable setting of a stage in the **Signal Chain**, such as the Amp's Gain, a **Cab/IR**'s mic or a delay **Model**'s Feedback; it is either a value within a range or a choice among named options, and an **FX Block**'s **Parameters** are those of its **Model**.
_Avoid_: knob (the control, not the setting), control, setting (alone)

**Parameter Group**:
A named set of related **Parameters** of one **Model**, such as the "Modulation" **Parameters** of a delay, that the editor shows together; only **Models** with many **Parameters** have them, and the **Nano Cortex** itself has no **Parameter Groups**.
_Avoid_: section, bank, page

**Category**:
A family of **Models** (Overdrive, Modulation, Delay, Reverb, …) that decides which **FX Blocks** may hold them.
_Avoid_: type, group

**Role**:
What a set of **Categories** does to the sound, such as Drive, Dynamics, Tone, Pitch, Modulation or Time, used by the editor to arrange **Models** for choosing; each **Category** belongs to exactly one **Role**, and the **Nano Cortex** itself has no **Roles**.
_Avoid_: group, section, family, super-category

**Tempo**:
The beats-per-minute value that tempo-synced **Models** follow, kept either per **Preset** or globally for the whole **Nano Cortex**.
_Avoid_: BPM (as a name for the setting), clock

**Metronome**:
The click the **Nano Cortex** itself can play at the **Tempo** (firmware 2.3 and later).
_Avoid_: click track

**Pedal Setting**:
A setting that belongs to the whole **Nano Cortex** and not to any **Preset**, such as its MIDI channel or LED brightness; a change applies at once and never makes **Unsaved Changes**.
_Avoid_: device setting, global setting, setting (alone)

### Storage on the pedal

**Footswitch Slot**:
One of the four places, labelled A1, B1, A2 and B2, that a **Preset** can be assigned to, so that a footswitch on the **Nano Cortex** loads it.
_Avoid_: footswitch bank, scene

**Capture Slot**:
One of the 25 on-pedal places (5 banks × 5) that hold a **Capture** ready for **Presets** to use.
_Avoid_: capture bank, capture position

**Cab Slot**:
One of the 5 on-pedal places that hold a **Cab/IR** ready for **Presets** to use.
_Avoid_: IR slot

**Library**:
The larger collection of factory and user **Captures** and **Cab/IRs** stored on the **Nano Cortex**, from which **Capture Slots** and **Cab Slots** are filled.
_Avoid_: cloud, collection

### Editor concepts

**Loaded Preset**:
The one **Preset** currently active on the **Nano Cortex**, which is the **Preset** the editor shows and edits.
_Avoid_: current preset, active preset, selected preset

**Unsaved Changes**:
Edits to the **Loaded Preset** that are live on the **Nano Cortex** but not yet stored; they are lost when another **Preset** is loaded or the pedal is switched off.
_Avoid_: dirty state, edit buffer, pending changes

**Save**:
Storing the **Loaded Preset**'s live settings, including its **Unsaved Changes**, into a **Preset** slot: its own slot, or another slot to make a **Copy**.
_Avoid_: write, commit, store

**Copy**:
A **Save** of the **Loaded Preset** into a different slot, replacing whatever **Preset** was there; the original slot keeps its stored settings.
_Avoid_: duplicate, save-as, clone

**Move**:
Relocating one **Preset** to another slot, shifting the **Presets** in between by one place.
_Avoid_: reorder, drag

**Swap**:
Exchanging the slots of two **Presets**, made of two **Moves**.
_Avoid_: exchange, switch (which suggests loading)

**Preset File**:
A file on the user's computer that holds one **Preset**'s full settings, made by exporting from the editor and written back to the **Nano Cortex** by importing.
_Avoid_: backup, patch file, export

**Stored Settings**:
The settings a **Preset** slot holds for the **Loaded Preset**, without its **Unsaved Changes**; a **Snapshot** of the **Loaded Preset** is made from them.
_Avoid_: stored baseline, saved state, original

**Snapshot**:
A copy of a **Preset**'s settings that the editor keeps in the browser automatically just before that **Preset** is overwritten on the **Nano Cortex**, so the overwrite can be undone by loading the **Snapshot** back as **Unsaved Changes**.
_Avoid_: backup, version, history entry

**Experimental Action**:
An action that writes to the **Nano Cortex** in a way not yet verified on the maintainer's pedal, available only after the user turns on experimental actions.
_Avoid_: beta feature, unsafe action

**Demo Device**:
A simulated **Nano Cortex** inside the editor that behaves like the real pedal, for trying the editor without one.
_Avoid_: mock, emulator, fake device, offline mode
