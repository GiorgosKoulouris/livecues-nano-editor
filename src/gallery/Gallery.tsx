// Every component in every state, for screenshots and accessibility checks. Served by the dev
// server only, at /editor/?gallery, so its sample words stay out of the strings module.
import { useState, type ComponentProps, type ReactNode } from 'react';
import { CATEGORIES, CATEGORY_NAMES } from '../ui/categories';
import { CategoryGlyph } from '../ui/CategoryGlyph';
import { Dialog } from '../ui/Dialog';
import { Dropdown } from '../ui/Dropdown';
import { Key } from '../ui/Key';
import { Knob } from '../ui/Knob';
import { KEY_VARIANTS } from '../ui/keyVariants';
import { Lockup } from '../ui/Lockup';
import { CHIP_SHAPES, CHIP_TONES, StateChip } from '../ui/StateChip';
import { t } from '../strings';
import styles from './Gallery.module.css';

const MODELS = [
  { value: 'green', label: 'Green 808' },
  { value: 'tape', label: 'Tape' },
];

const percent = (v: number) => `${v} %`;
const decibels = (v: number) => `${v.toFixed(1)} dB`;

function Specimen({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div className={styles.specimen} data-specimen={id}>
      {children}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="legend">{title}</h2>
      <div className={styles.row}>{children}</div>
    </section>
  );
}

/** A Knob that keeps its own value, and shows the last committed one for the tests. */
function GalleryKnob({
  initial,
  ...props
}: Omit<ComponentProps<typeof Knob>, 'value' | 'onChange' | 'onCommit'> & { initial: number }) {
  const [value, setValue] = useState(initial);
  const [committed, setCommitted] = useState(initial);
  return (
    <div data-committed={committed}>
      <Knob {...props} value={value} onChange={setValue} onCommit={setCommitted} />
    </div>
  );
}

export function Gallery() {
  const [model, setModel] = useState('tape');
  const [dialogOpen, setDialogOpen] = useState(false);
  const closeDialog = () => setDialogOpen(false);

  return (
    <main className={styles.gallery}>
      <title>Component gallery</title>
      <h1>Component gallery</h1>

      <Section title="Lockup">
        <Specimen id="lockup">
          <Lockup />
        </Specimen>
      </Section>

      <Section title="Type">
        <Specimen id="readout">
          <span className="readout">-24.0 dB 120 BPM</span>
        </Specimen>
      </Section>

      <Section title="Keys">
        {KEY_VARIANTS.map((variant) => (
          <div key={variant}>
            <Specimen id={`key-${variant}`}>
              <Key variant={variant}>{variant}</Key>
            </Specimen>
            <Specimen id={`key-${variant}-disabled`}>
              <Key variant={variant} disabled>
                {variant}
              </Key>
            </Specimen>
          </div>
        ))}
        <Specimen id="key-exp">
          <Key exp>Delete</Key>
        </Specimen>
        <Specimen id="key-held">
          <Key aria-pressed>Tuner</Key>
        </Specimen>
      </Section>

      <Section title="State chips">
        {CHIP_TONES.flatMap((tone) =>
          CHIP_SHAPES.flatMap((shape) =>
            [false, true].map((lit) => {
              const id = `chip-${tone}-${shape}${lit ? '-lit' : ''}`;
              return (
                <Specimen key={id} id={id}>
                  <StateChip tone={tone} shape={shape} lit={lit} word={`${tone} ${shape}`} />
                </Specimen>
              );
            }),
          ),
        )}
      </Section>

      <Section title="Category glyphs">
        {CATEGORIES.map((category) => (
          <Specimen key={category} id={`category-${category}`}>
            <div className={styles.row}>
              <CategoryGlyph category={category} />
              <span className="legend">{t(CATEGORY_NAMES[category])}</span>
            </div>
          </Specimen>
        ))}
      </Section>

      <Section title="Dropdowns">
        <Specimen id="dropdown">
          <Dropdown label="Model" options={MODELS} value={model} onValueChange={setModel} />
        </Specimen>
        <Specimen id="dropdown-disabled">
          <Dropdown
            label="Disabled model"
            options={MODELS}
            value="tape"
            onValueChange={setModel}
            disabled
          />
        </Specimen>
      </Section>

      <Section title="Dialog">
        <Key onClick={() => setDialogOpen(true)}>Open dialog</Key>
        <Dialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          title="Unsaved changes"
          description="Loading another Preset discards them."
        >
          <Key variant="quiet" onClick={closeDialog}>
            Cancel
          </Key>
          <Key variant="danger" onClick={closeDialog}>
            Discard
          </Key>
          <Key variant="lit" onClick={closeDialog}>
            Save
          </Key>
        </Dialog>
      </Section>

      <Section title="Knobs">
        <Specimen id="knob">
          <GalleryKnob label="Gain" initial={70} min={0} max={100} step={1} format={percent} />
        </Specimen>
        <Specimen id="knob-disabled">
          <GalleryKnob label="Level" initial={30} min={0} max={100} step={1} disabled />
        </Specimen>
        <Specimen id="knob-bipolar">
          <GalleryKnob
            label="Volume"
            initial={3}
            min={-24}
            max={12}
            step={0.5}
            format={decibels}
            bipolar
          />
        </Specimen>
        <Specimen id="knob-large">
          <GalleryKnob
            label="Drive"
            initial={70}
            min={0}
            max={100}
            step={1}
            format={percent}
            size="large"
          />
        </Specimen>
        <Specimen id="knob-large-disabled">
          <GalleryKnob
            label="Master"
            initial={30}
            min={0}
            max={100}
            step={1}
            size="large"
            disabled
          />
        </Specimen>
        <Specimen id="knob-large-bipolar">
          <GalleryKnob
            label="Trim"
            initial={3}
            min={-24}
            max={12}
            step={0.5}
            format={decibels}
            bipolar
            size="large"
          />
        </Specimen>
      </Section>
    </main>
  );
}
