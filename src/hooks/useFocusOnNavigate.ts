import { useEffect, useRef, type RefObject } from 'react';
import { useLocation } from 'react-router';
import { pageKey } from '../config/routes';

/** True when focus was on an element that the navigation removed from the page. */
function focusWasLost(): boolean {
  const active = document.activeElement;
  return !active || active === document.body || !active.isConnected;
}

/**
 * After an in-app navigation, moves focus to the main region so keyboard and screen-reader
 * users start at the new content instead of on a link that no longer exists:
 * - a different page (see pageKey) always moves focus;
 * - within one record, focus moves only if the chosen link was replaced (e.g. "View trend"
 *   inside a section). A section tab stays on screen, so focus stays on it.
 * The first render is left alone: a fresh page load already starts at the top.
 */
export function useFocusOnNavigate(target: RefObject<HTMLElement | null>): void {
  const location = useLocation();
  const key = pageKey(location.pathname);
  const previousKey = useRef(key);
  const previousLocation = useRef(location.key);

  useEffect(() => {
    if (previousLocation.current === location.key) return;
    previousLocation.current = location.key;
    const pageChanged = previousKey.current !== key;
    previousKey.current = key;
    if (pageChanged || focusWasLost()) target.current?.focus();
  }, [location.key, key, target]);
}
