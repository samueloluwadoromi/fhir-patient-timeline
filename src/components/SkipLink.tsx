import type { MouseEvent, RefObject } from 'react';

/**
 * The URL hash holds the route (HashRouter), so a plain "#main-content" link would
 * navigate to a page called "main-content". Focus is moved directly instead; the href
 * stays so the link still reads and behaves as a link.
 */
export function SkipLink({ target }: { target: RefObject<HTMLElement | null> }) {
  const skip = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    target.current?.focus();
  };
  return (
    <a className="skip-link" href="#main-content" onClick={skip}>
      Skip to main content
    </a>
  );
}
