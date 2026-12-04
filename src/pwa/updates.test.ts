import { describe, expect, it, vi } from 'vitest';
import { watchForUpdates } from './updates';

class FakeWorker extends EventTarget {
  state: ServiceWorkerState = 'installing';
  postMessage = vi.fn();
  become(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  active: object | null = null;
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  find(worker: FakeWorker) {
    this.installing = worker;
    this.dispatchEvent(new Event('updatefound'));
  }
}

async function setUp({
  controlled = true,
  active = true,
  waiting = null as FakeWorker | null,
} = {}) {
  const registration = new FakeRegistration();
  registration.waiting = waiting;
  // A first visit has no active version yet.
  registration.active = active ? {} : null;
  const container = Object.assign(new EventTarget(), {
    controller: controlled ? {} : null,
    register: vi.fn(async () => registration),
  });
  const reload = vi.fn();
  const updates = watchForUpdates(container as unknown as ServiceWorkerContainer, '/base/', reload);
  const changed = vi.fn();
  updates.subscribe(changed);
  await Promise.resolve();
  const takeOver = () => container.dispatchEvent(new Event('controllerchange'));
  return { updates, registration, container, reload, changed, takeOver };
}

function install(registration: FakeRegistration) {
  const worker = new FakeWorker();
  registration.find(worker);
  registration.installing = null;
  registration.waiting = worker;
  worker.become('installed');
  return worker;
}

describe('watchForUpdates', () => {
  it('registers the service worker under the base path', async () => {
    const { container } = await setUp();
    expect(container.register).toHaveBeenCalledWith('/base/sw.js', { scope: '/base/' });
  });

  it('is ready once a new version has installed and waits', async () => {
    const { updates, registration, changed } = await setUp();
    expect(updates.ready()).toBe(false);
    install(registration);
    expect(updates.ready()).toBe(true);
    expect(changed).toHaveBeenCalled();
  });

  it('is ready for a version that was already waiting', async () => {
    const { updates } = await setUp({ waiting: new FakeWorker() });
    expect(updates.ready()).toBe(true);
  });

  it('does not call the first install an update', async () => {
    const { updates, registration } = await setUp({ controlled: false, active: false });
    install(registration);
    expect(updates.ready()).toBe(false);
  });

  it('also sees an update after a hard reload, which leaves the page uncontrolled', async () => {
    const { updates, registration } = await setUp({ controlled: false });
    install(registration);
    expect(updates.ready()).toBe(true);
  });

  it('never reloads by itself, also when another tab takes the update', async () => {
    const { registration, reload, takeOver } = await setUp();
    const worker = install(registration);
    takeOver();
    expect(reload).not.toHaveBeenCalled();
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  it('on request, lets the waiting version take over and then reloads', async () => {
    const { updates, registration, reload, takeOver } = await setUp();
    const worker = install(registration);
    updates.reload();
    expect(worker.postMessage).toHaveBeenCalledWith('skipWaiting');
    expect(reload).not.toHaveBeenCalled();
    takeOver();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('just reloads when another tab already took the update', async () => {
    const { updates, registration, reload } = await setUp();
    install(registration);
    registration.waiting = null;
    updates.reload();
    expect(reload).toHaveBeenCalledOnce();
  });
});
