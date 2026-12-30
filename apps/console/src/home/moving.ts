/**
 * Makes a change that moves parts of the page, each from its place to its new one, as the sheet's
 * `view-transition-name`s say; at once where the browser cannot, or motion is unwanted.
 */
export function moving(change: () => void) {
  if ('startViewTransition' in document && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    document.startViewTransition(change);
  else change();
}
