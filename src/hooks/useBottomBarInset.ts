import { useEffect } from 'react';

/** Lift toasts above a page's docked mobile save bar (≤900px; the editor's by default) so they never cover Save. */
export function useBottomBarInset(height = '4.25rem') {
  useEffect(() => {
    const mq = window.matchMedia?.('(max-width: 900px)');
    if (!mq) return;
    const apply = () => document.documentElement.style.setProperty('--bottom-bar-h', mq.matches ? height : '0px');
    apply();
    mq.addEventListener('change', apply);
    return () => {
      mq.removeEventListener('change', apply);
      document.documentElement.style.removeProperty('--bottom-bar-h');
    };
  }, [height]);
}
