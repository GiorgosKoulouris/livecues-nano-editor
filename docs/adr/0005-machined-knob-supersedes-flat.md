# The knob is machined: a lit edge, a cast shadow and a knurled cap

ADR 0001 gave NanoEditor a flat, unshaded knob with no gloss. We now give the knob, and only the knob, subtle depth: a knurled ridge ring round the cap, a lit upper edge falling to shadow, a gradient cap top, and a soft cast shadow under the cap. This supersedes the "flat, unshaded, no gloss" clause of ADR 0001 for the knob. The rest of 0001 stands: Silkscreen tokens, a monospaced readout, and Signal Orange only while dragging (and as the focus ring).

The stage panel redesign wanted a more modern, device-like knob. Of three directions mocked (refined flat, machined, skeuomorphic), machined was chosen: it reads as hardware without turning the editor into a photograph of one. A full 3D cap was rejected as too far from the Silkscreen look.

## Consequences

- The scale ring (track and value arc) stays flat. Only the cap has depth.
- Keys, panels, dialogs and the Signal Chain stay flat, square and chamfered. The Only Glow Rule still holds for them.
- The cap's colours are tokens (`--cap-*` in `tokens.css`), not literals in the component.
- The knob comes in two sizes, large and small, and only the fixed-stage faceplates use the large one.
