import { useSyncExternalStore } from 'react';
import type { EditorState, Session } from '../../session';

export const useEditorState = ({ store }: Session): EditorState =>
  useSyncExternalStore(store.subscribe, store.getState);
