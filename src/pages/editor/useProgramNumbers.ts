/** Whether the Preset list shows Program Change numbers, remembered by the browser. */
import { useState } from 'react';

const STORAGE_KEY = 'nanoeditor.programNumbers';

/** The choice that storage would not take, kept for this visit only. */
let unstored: boolean | null = null;

function read(): boolean {
  if (unstored !== null) return unstored;
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

function write(on: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
    unstored = null;
  } catch {
    unstored = on;
  }
}

export function useProgramNumbers() {
  const [on, setOn] = useState(read);
  const toggle = () => {
    write(!on);
    setOn(!on);
  };
  return { on, toggle };
}
