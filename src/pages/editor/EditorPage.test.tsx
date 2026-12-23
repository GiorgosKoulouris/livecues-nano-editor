import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoDevice, type DemoOptions } from '../../demo/device';
import { Session } from '../../session';
import { EditorPage } from './EditorPage';

const sessions: Session[] = [];
beforeEach(() => localStorage.clear());
afterEach(() => sessions.splice(0).forEach((session) => session.disconnect()));

function open(options: DemoOptions & { demo?: boolean; supported?: boolean } = {}) {
  const { demo = true, supported = true, ...device } = options;
  const pedal = new DemoDevice(device);
  const session = new Session(pedal);
  sessions.push(session);
  const onTryDemo = vi.fn();
  render(<EditorPage session={session} demo={demo} supported={supported} onTryDemo={onTryDemo} />);
  return { pedal, session, onTryDemo, user: userEvent.setup() };
}

async function connected(options?: Parameters<typeof open>[0]) {
  const editor = open(options);
  await editor.user.click(screen.getByRole('button', { name: 'Connect' }));
  await screen.findByRole('button', { name: /^01 Glass Clean/ });
  // The Signal Chain follows the dump of the Loaded Preset.
  await screen.findByRole('button', { name: /^Amp/ });
  return editor;
}

const row = (name: RegExp) =>
  within(screen.getByRole('navigation', { name: 'Presets' })).getByRole('button', { name });
const edit = (session: Session) =>
  act(() => void session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 200 }));
const unsaved = () => screen.findByRole('button', { name: /Unsaved Changes/ });

describe('Connect screen', () => {
  it('offers Connect, the Cortex Cloud reminder and the demo', async () => {
    const { user, onTryDemo } = open({ demo: false });
    expect(screen.getByRole('button', { name: 'Connect' })).toHaveAttribute('data-variant', 'lit');
    expect(screen.getByText(/Close Cortex Cloud first/)).toBeInTheDocument();
    expect(screen.getByText('Disconnected')).toBeInTheDocument();
    expect(screen.queryByText('Demo')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try the Demo' }));
    expect(onTryDemo).toHaveBeenCalled();
  });

  it('explains an unsupported browser and offers only the demo', () => {
    open({ demo: false, supported: false });
    expect(screen.getByText(/Chrome or Edge on desktop/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try the Demo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect' })).not.toBeInTheDocument();
  });
});

describe('the way home', () => {
  const lockup = () => screen.getByRole('link', { name: 'LiveCues NanoEditor' });
  afterEach(() => vi.unstubAllGlobals());

  /** Clicks the lockup, and says whether the browser was left to follow the link. */
  function follow(init?: MouseEventInit) {
    let followed = false;
    const record = (event: Event) => {
      followed = !event.defaultPrevented;
      event.preventDefault(); // jsdom cannot navigate.
    };
    window.addEventListener('click', record, { once: true });
    fireEvent.click(lockup(), init);
    return followed;
  }

  function stubAssign() {
    const assign = vi.fn();
    vi.stubGlobal('location', { assign });
    return assign;
  }

  it.each([
    ['on the Connect screen', () => open({ demo: false })],
    ['in the Demo, Connect screen included', () => open()],
    ['in the connected Demo', () => connected()],
  ])('goes straight home %s', async (_name, arrive) => {
    await arrive();
    expect(lockup()).toHaveAttribute('href', '/');
    expect(lockup()).not.toHaveAttribute('target');
    expect(follow()).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks first with a pedal connected, and Cancel keeps the page and the connection', async () => {
    const { user, session } = await connected({ demo: false });
    const assign = stubAssign();
    expect(follow()).toBe(false);
    const dialog = screen.getByRole('dialog', { name: 'Leave the editor?' });
    expect(dialog).toHaveAccessibleDescription(
      'Leaving disconnects your Nano Cortex. Unsaved Changes stay on the pedal.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(session.store.getState().connection).toBe('connected');
    expect(assign).not.toHaveBeenCalled();

    follow();
    await user.click(screen.getByRole('button', { name: 'Leave' }));
    expect(assign).toHaveBeenCalledWith('/');
  });

  it('asks first while a pedal is connecting', () => {
    const { session } = open({ demo: false });
    act(() => void session.connect());
    expect(session.store.getState().connection).toBe('connecting');
    expect(follow()).toBe(false);
    expect(screen.getByRole('dialog', { name: 'Leave the editor?' })).toBeInTheDocument();
  });

  it('drops the question if the pedal goes away', async () => {
    const { session } = await connected({ demo: false });
    follow();
    act(() => session.disconnect());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(follow()).toBe(true);
  });

  it.each(['ctrlKey', 'metaKey', 'shiftKey'])(
    'leaves a %s click, which keeps this page, to the browser',
    async (modifier) => {
      await connected({ demo: false });
      expect(follow({ [modifier]: true })).toBe(true);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );
});

describe('connected editor', () => {
  it('shows the firmware, DEMO, 64 Presets and the Loaded Preset', async () => {
    await connected();
    expect(screen.getByText('Connected · fw 2.3.0')).toBeInTheDocument();
    expect(screen.getByText('Demo')).toBeInTheDocument();
    const rows = within(screen.getByRole('navigation', { name: 'Presets' }));
    expect(rows.getAllByRole('listitem')).toHaveLength(64);
    expect(row(/^01 Glass Clean/)).toHaveAttribute('aria-current', 'true');
    const [help] = screen.getAllByRole('link', { name: 'Help' });
    expect(help).toHaveAttribute('href', '/help/#signal-chain');
  });

  it('shows the Signal Chain with Amp selected, and selects another stage', async () => {
    const { user } = await connected();
    const strip = within(screen.getByRole('list', { name: 'Signal Chain' }));
    expect(strip.getAllByRole('button').map((key) => key.textContent)).toEqual([
      expect.stringMatching(/^Gate.*Off/),
      expect.stringMatching(/^CompressorPre FX 1Opto Comp \(M\).*On/),
      expect.stringMatching(/Pre FX 2.*Off/),
      expect.stringMatching(/^Capture.*On/),
      expect.stringMatching(/^Amp.*On/),
      expect.stringMatching(/^Cab\/IR.*On/),
      expect.stringMatching(/^ModulationPost FX 1Chief CE2W.*Off/),
      expect.stringMatching(/Post FX 2.*Off/),
      expect.stringMatching(/^Delay\/ReverbPost FX 3Mind Hall.*On/),
    ]);
    const amp = strip.getByRole('button', { name: /^Amp/ });
    const gate = strip.getByRole('button', { name: /^Gate/ });
    expect(amp).toHaveAttribute('aria-current', 'true');
    await user.click(gate);
    expect(gate).toHaveAttribute('aria-current', 'true');
    expect(amp).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('heading', { name: 'Gate' })).toBeInTheDocument();
  });

  it('loads a Preset on a click', async () => {
    const { user } = await connected();
    await user.click(row(/^02 Edge of Breakup/));
    await vi.waitFor(() =>
      expect(row(/^02 Edge of Breakup/)).toHaveAttribute('aria-current', 'true'),
    );
  });

  it('takes a click on the old row while another Preset is still loading', async () => {
    const { user, session } = await connected();
    await user.click(row(/^02 Edge of Breakup/));
    await user.click(row(/^01 Glass Clean/));
    await vi.waitFor(() => expect(session.store.getState().loadingPreset).toBeNull(), {
      timeout: 3000,
    });
    expect(session.store.getState().loadedPreset?.index).toBe(0);
  });

  it('disconnects from the menu', async () => {
    const { user } = await connected();
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Disconnect' }));
    expect(screen.getByRole('button', { name: 'Connect' })).toBeInTheDocument();
    expect(screen.getByText('Disconnected')).toBeInTheDocument();
  });

  it('says why the connection ended', async () => {
    const { pedal } = await connected();
    act(() => pedal.drop());
    expect(screen.getByRole('alert')).toHaveTextContent('connection to the pedal was lost');
  });
});

describe('Unsaved Changes guard', () => {
  it('agrees with the marker in the Preset list as soon as a control is moved', async () => {
    await connected();
    const next = row(/^02 Edge of Breakup/);
    expect(row(/^01 Glass Clean/)).not.toHaveTextContent('Unsaved Changes');
    // Nothing can arrive from the pedal between these.
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Gain' }), { key: 'ArrowUp' });
    expect(row(/^01 Glass Clean/)).toHaveTextContent('Unsaved Changes');
    fireEvent.click(next);
    expect(screen.getByRole('dialog', { name: 'Unsaved Changes' })).toBeInTheDocument();
  });

  it('asks before loading another Preset, and Cancel keeps the changes', async () => {
    const { user, session } = await connected();
    edit(session);
    expect(await unsaved()).toBe(row(/^01 Glass Clean/));
    await user.click(row(/^02 Edge of Breakup/));
    const dialog = within(screen.getByRole('dialog', { name: 'Unsaved Changes' }));
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(session.store.getState().loadedPreset?.index).toBe(0);
  });

  it('loads the Preset on Discard', async () => {
    const { user, session } = await connected();
    edit(session);
    await unsaved();
    await user.click(row(/^02 Edge of Breakup/));
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await vi.waitFor(() =>
      expect(row(/^02 Edge of Breakup/)).toHaveAttribute('aria-current', 'true'),
    );
    expect(screen.queryByText(/discarded on the pedal/)).not.toBeInTheDocument();
  });

  it('is dropped when the pedal changes the Preset meanwhile', async () => {
    const { user, session, pedal } = await connected();
    edit(session);
    await unsaved();
    await user.click(row(/^03 Brit Crunch/));
    act(() => pedal.pressFootswitch('b1'));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Save', () => {
  it('Saves the changes and clears the marker', async () => {
    const { user, session } = await connected();
    edit(session);
    await unsaved();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(row(/^01 Glass Clean/)).not.toHaveTextContent('Unsaved'));
  });

  it('from the guard Saves the changes, then loads the other Preset', async () => {
    const { user, session } = await connected();
    edit(session);
    await unsaved();
    await user.click(row(/^02 Edge of Breakup/));
    const dialog = within(screen.getByRole('dialog', { name: 'Unsaved Changes' }));
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await vi.waitFor(() =>
      expect(row(/^02 Edge of Breakup/)).toHaveAttribute('aria-current', 'true'),
    );
    expect(session.log.export()).toContain('SavePresetResponse');
  });

  it('from the guard loads nothing when it fails, and says so', async () => {
    const { user, session } = await connected();
    session.beforeOverwrite = () => Promise.reject(new Error('no room'));
    edit(session);
    await unsaved();
    await user.click(row(/^02 Edge of Breakup/));
    const dialog = within(screen.getByRole('dialog', { name: 'Unsaved Changes' }));
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Save failed/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(session.store.getState().loadedPreset?.index).toBe(0);
    expect(row(/^01 Glass Clean/)).toHaveTextContent('Unsaved Changes');
  });
});

describe('Rename', () => {
  async function renaming() {
    const editor = await connected();
    await editor.user.click(screen.getByRole('button', { name: 'Rename' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Rename Preset' }));
    const field = dialog.getByRole('textbox', { name: 'Preset name' });
    const submit = async (name: string) => {
      await editor.user.clear(field);
      if (name) await editor.user.type(field, name);
      await editor.user.click(dialog.getByRole('button', { name: 'Rename' }));
    };
    return { ...editor, dialog, field, submit };
  }

  it.each([
    ['abc', 'Use at least 4 characters.'],
    ['edge of breakup', 'Another Preset already has this name.'],
    ['é'.repeat(33), /too long/],
  ])('says which rule %s breaks, and sends nothing', async (name, message) => {
    const { session, dialog, field, submit } = await renaming();
    expect(field).toHaveValue('Glass Clean');
    await submit(name);
    expect(dialog.getByRole('alert')).toHaveTextContent(message);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(session.log.export()).not.toContain('RenamePresetRequest');
  });

  it('sends the trimmed name, updates the list and closes', async () => {
    const { submit } = await renaming();
    await submit('  Fresh Name  ');
    await vi.waitFor(() => expect(row(/^01 Fresh Name/)).toBeInTheDocument());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is dropped when the pedal changes the Preset', async () => {
    const { pedal } = await renaming();
    act(() => pedal.pressFootswitch('b1'));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Preset changes on the pedal', () => {
  it('follows them and says that changes were discarded', async () => {
    const { session, pedal } = await connected();
    edit(session);
    await unsaved();
    act(() => pedal.pressFootswitch('b1'));
    expect(await screen.findByText('Unsaved changes discarded on the pedal')).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(row(/^02 Edge of Breakup/)).toHaveAttribute('aria-current', 'true'),
    );
    expect(session.log.export()).toContain('unsavedDiscarded');
  });
});

describe('untested firmware', () => {
  it('warns, and shows the dialog once per version', async () => {
    // Not `connected`: the dialog hides the rows behind it.
    const first = open({ firmware: '9.9.9' });
    await first.user.click(screen.getByRole('button', { name: 'Connect' }));
    const dialog = await screen.findByRole('dialog', { name: 'Untested firmware' });
    expect(dialog).toHaveTextContent('9.9.9');
    await first.user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Untested firmware: editing may misbehave')).toBeInTheDocument();

    await first.user.click(screen.getByRole('button', { name: 'Menu' }));
    await first.user.click(screen.getByRole('menuitem', { name: 'Disconnect' }));
    await first.user.click(screen.getByRole('button', { name: 'Connect' }));
    await screen.findByText('Connected · fw 9.9.9');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
