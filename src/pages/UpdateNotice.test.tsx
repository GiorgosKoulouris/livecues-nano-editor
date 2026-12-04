import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DemoDevice } from '../demo/device';
import { UpdatesContext } from '../pwa/context';
import { Session } from '../session';
import { EditorPage } from './editor/EditorPage';
import { HelpPage } from './help/HelpPage';
import { LandingPage } from './landing/LandingPage';

function renderWithUpdate(page: ReactNode) {
  const reload = vi.fn();
  render(
    <UpdatesContext value={{ subscribe: () => () => {}, ready: () => true, reload }}>
      {page}
    </UpdatesContext>,
  );
  return { reload, user: userEvent.setup() };
}

const editor = (session: Session, demo = false) => (
  <EditorPage session={session} demo={demo} supported onTryDemo={() => {}} />
);

async function connected() {
  const session = new Session(new DemoDevice());
  await act(() => session.connect());
  return session;
}

const reloadKey = () => screen.getByRole('button', { name: 'Reload' });
const WARNING = 'Reloading disconnects your Nano Cortex. Unsaved changes stay on the pedal.';

describe('update notice', () => {
  it.each([
    ['landing', () => <LandingPage situation="ready" />],
    ['editor', () => editor(new Session(new DemoDevice()))],
    ['help', () => <HelpPage />],
  ])('offers the reload on the %s page', async (_name, page) => {
    const { reload, user } = renderWithUpdate(page());
    expect(screen.getByText('Update ready')).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    await user.click(reloadKey());
    expect(reload).toHaveBeenCalledOnce();
  });

  it('is absent without a new version', () => {
    render(<HelpPage />);
    expect(screen.queryByText('Update ready')).not.toBeInTheDocument();
  });

  it('asks first while a pedal is connected', async () => {
    const { reload, user } = renderWithUpdate(editor(await connected()));
    await user.click(reloadKey());
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(WARNING);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();

    await user.click(reloadKey());
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does not ask with the Demo Device, which is not a pedal', async () => {
    const { reload, user } = renderWithUpdate(editor(await connected(), true));
    await user.click(reloadKey());
    expect(reload).toHaveBeenCalledOnce();
  });
});
