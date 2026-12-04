import { fireEvent, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { describe, expect, it, vi } from 'vitest';

import { MapPanel } from './MapPanel';

// F-440-2-R1-04: Esc closes the panel from inside it, but not from a box it opened, drawn inside it or
// elsewhere on the page (the enlarged view), which closes itself.
describe('MapPanel and Esc', () => {
  it('closes from inside, not from a box drawn elsewhere', () => {
    const onClose = vi.fn();
    render(
      <MapPanel label="Synthetic well" eyebrow="Well" title="00/00-00-000-00W0/0" onClose={onClose}>
        <button type="button">Inside</button>
        <div role="dialog" aria-label="Enlarged">
          <button type="button">In its own box</button>
        </div>
        {createPortal(<button type="button">Elsewhere</button>, document.body)}
      </MapPanel>,
    );
    fireEvent.keyDown(screen.getByRole('button', { name: 'Elsewhere' }), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    // The enlarged 3D view is drawn inside the panel, in a box of its own (F-440-2-R1-04).
    fireEvent.keyDown(screen.getByRole('button', { name: 'In its own box' }), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Inside' }), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
