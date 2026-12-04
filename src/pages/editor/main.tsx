import { mountPage } from '../mountPage';
import { EditorPage } from './EditorPage';

// The component gallery exists on the dev server only; a build drops the branch and the import.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('gallery')) {
  void import('../../gallery/Gallery').then(({ Gallery }) => mountPage(<Gallery />));
} else {
  mountPage(<EditorPage />);
}
