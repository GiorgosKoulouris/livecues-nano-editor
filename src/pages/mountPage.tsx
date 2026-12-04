import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { UpdatesContext } from '../pwa/context';
import { NO_UPDATES, watchForUpdates } from '../pwa/updates';
import '../ui/tokens.css';
import '../ui/base.css';

// Only a build has a service worker (see config/pwa.ts), and only a secure context can run it.
const updates =
  import.meta.env.PROD && 'serviceWorker' in navigator
    ? watchForUpdates(navigator.serviceWorker, import.meta.env.BASE_URL, () => location.reload())
    : NO_UPDATES;

export function mountPage(page: ReactNode): void {
  const root = document.getElementById('root');
  if (!root) throw new Error('The page has no #root element');
  createRoot(root).render(
    <StrictMode>
      <UpdatesContext value={updates}>{page}</UpdatesContext>
    </StrictMode>,
  );
}
