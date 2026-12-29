import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import { FullScreen } from './FullScreen';

function Piece() {
  const ref = useRef<HTMLElement>(null);
  return (
    <section ref={ref}>
      <FullScreen of={ref} />
    </section>
  );
}
const set = (name: string, value: unknown) =>
  Object.defineProperty(document, name, { value, configurable: true });

afterEach(() => {
  for (const name of ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen'])
    Reflect.deleteProperty(document, name);
  Reflect.deleteProperty(Element.prototype, 'requestFullscreen');
});

it('gives the piece the whole screen, takes it back, and leaves when another page opens', async () => {
  const to = (element: Element | null) => {
    set('fullscreenElement', element);
    act(() => {
      document.dispatchEvent(new Event('fullscreenchange'));
    });
  };
  const leave = vi.fn(() => {
    to(null);
    return Promise.resolve();
  });
  set('fullscreenEnabled', true);
  set('fullscreenElement', null);
  set('exitFullscreen', leave);
  Element.prototype.requestFullscreen = vi.fn(function (this: Element) {
    to(this);
    return Promise.resolve();
  });
  const user = userEvent.setup();
  render(<Piece />);
  await user.click(screen.getByRole('button', { name: 'Full screen' }));
  await user.click(screen.getByRole('button', { name: 'Leave full screen' }));
  expect(leave).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole('button', { name: 'Full screen' }));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(leave).toHaveBeenCalledTimes(2);
});

it('is not offered where the browser cannot do it', () => {
  render(<Piece />);
  expect(screen.queryByRole('button')).toBeNull();
});
