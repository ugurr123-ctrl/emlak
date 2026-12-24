/** Prevent Safari’s non-standard page-scale gesture; leave pointer/touch
 * propagation intact so map and camera controls still handle local zoom. */
export function installViewportGestureGuard(root: Document): () => void {
  const preventPageScale = (event: Event) => {
    if (event.cancelable) event.preventDefault();
  };
  const events = ['gesturestart', 'gesturechange'] as const;
  for (const type of events) root.addEventListener(type, preventPageScale, { passive: false, capture: true });
  return () => {
    for (const type of events) root.removeEventListener(type, preventPageScale, { capture: true });
  };
}
