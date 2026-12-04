import { DemoDevice } from '../../demo/device';
import { demoOptions } from '../../demo/options';
import { browserBluetooth, Session, WebBluetoothTransport } from '../../session';
import { mountPage } from '../mountPage';
import { EditorPage } from './EditorPage';

function mountEditor() {
  const options = demoOptions(location.search, import.meta.env.DEV);
  const device = options && new DemoDevice(options);
  const session = new Session(device ?? new WebBluetoothTransport());

  if (device) {
    // For the end-to-end tests, and for trying what happens on the pedal itself.
    Object.assign(window, { nanoEditorDemo: { device, session } });
    // The Demo Device needs no user gesture and no device chooser.
    void session.connect();
  }

  mountPage(
    <EditorPage
      session={session}
      demo={device !== null}
      supported={browserBluetooth() !== undefined}
      onTryDemo={() => location.assign('?demo')}
    />,
  );
}

// The component gallery exists on the dev server only; a build drops the branch and the import.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('gallery')) {
  void import('../../gallery/Gallery').then(({ Gallery }) => mountPage(<Gallery />));
} else {
  mountEditor();
}
