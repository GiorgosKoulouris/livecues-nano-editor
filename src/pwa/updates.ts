/** A newer release that the service worker has downloaded (spec §2). */
export type Updates = {
  subscribe: (listener: () => void) => () => void;
  /** A new version waits for a reload. */
  ready: () => boolean;
  /** Switches to the new version. The only thing that ever reloads the page. */
  reload: () => void;
};

export const NO_UPDATES: Updates = {
  subscribe: () => () => {},
  ready: () => false,
  reload: () => {},
};

/** Registers the service worker of the site under `base` and watches for new versions. */
export function watchForUpdates(
  container: ServiceWorkerContainer,
  base: string,
  reloadPage: () => void,
): Updates {
  const listeners = new Set<() => void>();
  let registration: ServiceWorkerRegistration | undefined;
  let ready = false;
  let reloadRequested = false;

  const announce = () => {
    ready = true;
    listeners.forEach((listener) => listener());
  };
  // Only beside an active version is a new one an update; a first install has none. The page's
  // controller can't tell: after a hard reload there is none.
  const isUpdate = (worker: ServiceWorker) =>
    Boolean(registration?.active) && registration?.active !== worker;
  const follow = (worker: ServiceWorker) => {
    const check = () => {
      if (worker.state === 'installed' && isUpdate(worker)) announce();
    };
    worker.addEventListener('statechange', check);
    check();
  };

  // Another tab's Reload changes the controller too: this page then stays as it is.
  container.addEventListener('controllerchange', () => {
    if (reloadRequested) reloadPage();
  });
  container.register(`${base}sw.js`, { scope: base }).then(
    (registered) => {
      registration = registered;
      if (registered.waiting && isUpdate(registered.waiting)) announce();
      if (registered.installing) follow(registered.installing);
      registered.addEventListener('updatefound', () => {
        if (registered.installing) follow(registered.installing);
      });
    },
    // The site works without one; it just isn't available offline.
    (error: unknown) => console.warn('No service worker:', error),
  );

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    ready: () => ready,
    reload() {
      const waiting = registration?.waiting;
      if (!waiting) return reloadPage();
      reloadRequested = true;
      waiting.postMessage('skipWaiting');
    },
  };
}
