// The pointer over the map's layers (F-456-10-R1-02): a hand while the pointer is over any layer
// that can be clicked. Each layer says when the pointer enters and leaves it; the cursor follows
// all of them together, so leaving a well's mark that lies on a pipeline keeps the hand while the
// pointer stays on the line.

/** The canvas whose cursor is set, and the layers the pointer is over, per canvas. */
const over = new WeakMap<object, Set<string>>();

export function setHover(canvas: { style: { cursor: string } }, layer: string, on: boolean): void {
  let layers = over.get(canvas);
  if (!layers) {
    layers = new Set();
    over.set(canvas, layers);
  }
  if (on) layers.add(layer);
  else layers.delete(layer);
  canvas.style.cursor = layers.size > 0 ? 'pointer' : '';
}
