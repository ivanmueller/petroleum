import { useSyncExternalStore } from 'react';

// Single-key shortcuts (F-444-R1-02; WCAG 2.1.4): whether "/", "?" and G then H or M work
// outside a text box. The profile menu's Single-key shortcuts switch turns them off, for people
// whose speech input or tremor would set them off by accident; Ctrl+K and every visible control
// keep working. Kept in this browser (localStorage); on until someone turns it off.

export const LETTER_KEYS_STORAGE_KEY = 'gss.letter-keys';
const CHANGE = 'app:letter-keys';

/** The saved choice; on when nothing is saved or storage is blocked. */
export function readLetterKeys(): boolean {
  try {
    return window.localStorage.getItem(LETTER_KEYS_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

// The choice in force, kept here so it also lasts for the session when storage is blocked.
let current: boolean | null = null;

function snapshot(): boolean {
  current ??= readLetterKeys();
  return current;
}

/** Saves the choice and applies it, here and in the app's other open tabs. */
export function setLetterKeys(on: boolean) {
  try {
    if (on) window.localStorage.removeItem(LETTER_KEYS_STORAGE_KEY);
    else window.localStorage.setItem(LETTER_KEYS_STORAGE_KEY, 'off');
  } catch {
    // Storage blocked: the choice still holds until the page reloads.
  }
  current = on;
  window.dispatchEvent(new Event(CHANGE));
}

function subscribe(onChange: () => void) {
  const stored = (event: StorageEvent) => {
    if (event.key !== LETTER_KEYS_STORAGE_KEY && event.key !== null) return;
    current = readLetterKeys();
    onChange();
  };
  window.addEventListener(CHANGE, onChange);
  window.addEventListener('storage', stored);
  return () => {
    window.removeEventListener(CHANGE, onChange);
    window.removeEventListener('storage', stored);
  };
}

/** Whether single-key shortcuts are on, and a setter, for the switch and the frame. */
export function useLetterKeys(): [boolean, (on: boolean) => void] {
  return [useSyncExternalStore(subscribe, snapshot), setLetterKeys];
}
