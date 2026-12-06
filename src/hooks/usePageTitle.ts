import { useEffect } from 'react';
import { APP_NAME } from '../config/app';

/** Sets the browser tab title so each route is announced distinctly by screen readers. */
export function usePageTitle(pageTitle: string): void {
  useEffect(() => {
    document.title = `${pageTitle} · ${APP_NAME}`;
  }, [pageTitle]);
}
