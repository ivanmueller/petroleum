// The eye that shows or hides a layer (F-491; the board "Layers as a column, legend behind a
// button"): on show only while the pointer is over its row or the focus is in it, and always while
// the layer is hidden, when it is the crossed eye (app.css, `.layer-row .hv`).

/** The eye of one layer's row. Its name stays "Show <layer>"; pressed means the layer is shown. */
export function LayerEye({
  name,
  on,
  onToggle,
  label,
}: {
  name: string;
  on: boolean;
  onToggle: () => void;
  /**
   * Its name where "Show <name>" would mislead: a filter's eye is "Apply the <filter> filter",
   * pressed while it applies, its title "Turn off" or "Turn on" (F-502-1).
   */
  label?: string;
}) {
  return (
    <button
      type="button"
      className="ib ib-small hv eye"
      aria-label={label ?? `Show ${name}`}
      aria-pressed={on}
      title={
        label ? (on ? `Turn off ${name}` : `Turn on ${name}`) : on ? `Hide ${name}` : `Show ${name}`
      }
      onClick={onToggle}
    >
      {on ? (
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
          <circle cx="8" cy="8" r="2" />
        </svg>
      ) : (
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M6.6 3.7A6.7 6.7 0 0 1 8 3.5c4 0 6.5 4.5 6.5 4.5a12 12 0 0 1-1.6 2.1M4.2 4.9C2.5 6.1 1.5 8 1.5 8S4 12.5 8 12.5c1.3 0 2.4-.4 3.3-1M6.6 6.6a2 2 0 0 0 2.8 2.8M2 2l12 12" />
        </svg>
      )}
    </button>
  );
}

/** The plain sidebar outline (F-491): the column's hide button, and its show button on the map. */
export function SidebarIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2" y="2.75" width="12" height="10.5" rx="2" />
      <path d="M6.25 2.75v10.5" />
    </svg>
  );
}

/** The legend button's mark: two swatches and their lines. */
export function LegendIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2" y="2.5" width="3" height="3" rx=".6" />
      <rect x="2" y="10.5" width="3" height="3" rx=".6" />
      <path d="M7.5 4h6.5M7.5 12h6.5" />
    </svg>
  );
}
