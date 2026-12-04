import { describe, expect, it } from 'vitest';

import { initials } from '../components/ProfileMenu';
import { frameAct, mapAct } from './frameKeys';

function press(
  key: string,
  options: Partial<KeyboardEvent> = {},
  target: EventTarget | null = null,
) {
  return { key, ctrlKey: false, metaKey: false, altKey: false, target, ...options };
}

function element(html: string, select: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = html;
  const found = host.querySelector(select);
  if (!(found instanceof HTMLElement)) throw new Error(select);
  return found;
}

describe('the frame keys (F-444)', () => {
  it('opens search with "/", Ctrl+K and Cmd+K, and the list with "?"', () => {
    expect(frameAct(press('/'), false)).toBe('search');
    expect(frameAct(press('k', { ctrlKey: true }), false)).toBe('search');
    expect(frameAct(press('K', { metaKey: true }), false)).toBe('search');
    expect(frameAct(press('?'), false)).toBe('keys');
  });

  it('goes home or to the map only with G just before', () => {
    expect(frameAct(press('g'), false)).toBe('g');
    expect(frameAct(press('h'), true)).toBe('home');
    expect(frameAct(press('m'), true)).toBe('map');
    expect(frameAct(press('h'), false)).toBeNull();
    expect(frameAct(press('m'), false)).toBeNull();
  });

  it('leaves the browser’s own keys and Alt alone', () => {
    expect(frameAct(press('/', { ctrlKey: true }), false)).toBeNull();
    expect(frameAct(press('k', { ctrlKey: true, altKey: true }), false)).toBeNull();
    expect(frameAct(press('g', { altKey: true }), false)).toBeNull();
  });

  it('leaves typing alone, but Ctrl+K still opens search from a text box', () => {
    const text = element('<input type="text">', 'input');
    expect(frameAct(press('/', {}, text), false)).toBeNull();
    expect(frameAct(press('h', {}, text), true)).toBeNull();
    expect(frameAct(press('k', { ctrlKey: true }, text), false)).toBe('search');
    expect(
      frameAct(press('/', {}, element('<textarea></textarea>', 'textarea')), false),
    ).toBeNull();
    expect(frameAct(press('/', {}, element('<select></select>', 'select')), false)).toBeNull();
    const editable = element('<div contenteditable="true"></div>', 'div');
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(frameAct(press('/', {}, editable), false)).toBeNull();
    // A box or a button takes no text: the keys work there.
    expect(frameAct(press('/', {}, element('<input type="checkbox">', 'input')), false)).toBe(
      'search',
    );
  });

  it('leaves a dialog’s and a menu’s keys to them, Ctrl+K too in a dialog', () => {
    const inDialog = element('<div role="dialog"><button>x</button></div>', 'button');
    expect(frameAct(press('/', {}, inDialog), false)).toBeNull();
    expect(frameAct(press('k', { ctrlKey: true }, inDialog), false)).toBeNull();
    const inMenu = element(
      '<div role="menu"><div role="menuitem" tabindex="0">x</div></div>',
      '[role="menuitem"]',
    );
    expect(frameAct(press('g', {}, inMenu), false)).toBeNull();
  });
});

describe('the single-key shortcuts turned off (F-444-R1-02)', () => {
  it('leaves only Ctrl+K', () => {
    expect(frameAct(press('/'), false, false)).toBeNull();
    expect(frameAct(press('?'), false, false)).toBeNull();
    expect(frameAct(press('g'), false, false)).toBeNull();
    expect(frameAct(press('h'), true, false)).toBeNull();
    expect(frameAct(press('k', { ctrlKey: true }), false, false)).toBe('search');
  });
});

describe('the map page’s keys (F-440, part 2)', () => {
  it('folds the legend with "[" and hides the details with "]"', () => {
    expect(mapAct(press('['), true)).toBe('legend');
    expect(mapAct(press(']'), true)).toBe('details');
    expect(mapAct(press('/'), true)).toBeNull();
  });

  it('keeps to the frame’s rules: not while typing, in a dialog, with Ctrl, Alt or Cmd, or turned off', () => {
    const box = element('<input type="text">', 'input');
    expect(mapAct(press('[', {}, box), true)).toBeNull();
    const inDialog = element('<div role="dialog"><button>x</button></div>', 'button');
    expect(mapAct(press(']', {}, inDialog), true)).toBeNull();
    expect(mapAct(press('[', { ctrlKey: true }), true)).toBeNull();
    expect(mapAct(press('[', { altKey: true }), true)).toBeNull();
    expect(mapAct(press(']', { metaKey: true }), true)).toBeNull();
    expect(mapAct(press('['), false)).toBeNull();
    // A switch takes no text: the keys work from it.
    const toggle = element('<input type="checkbox">', 'input');
    expect(mapAct(press('[', {}, toggle), true)).toBe('legend');
  });

  it('closes the details with Esc, the single keys off too, but not from a box or a dialog', () => {
    expect(mapAct(press('Escape'), true)).toBe('close');
    expect(mapAct(press('Escape'), false)).toBe('close');
    expect(mapAct(press('Escape', {}, element('<input type="text">', 'input')), true)).toBeNull();
    const inDialog = element('<div role="dialog"><button>x</button></div>', 'button');
    expect(mapAct(press('Escape', {}, inDialog), true)).toBeNull();
  });
});

describe('initials (F-444)', () => {
  it('takes the first letter of up to two names', () => {
    expect(initials('Ivan M.')).toBe('IM');
    expect(initials('alice')).toBe('A');
    expect(initials('Émile Zola Third')).toBe('ÉZ');
    expect(initials(null)).toBeNull();
    expect(initials('  ')).toBeNull();
  });
});
