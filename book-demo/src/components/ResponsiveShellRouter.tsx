/**
 * Non-Blocking Responsive Shell Switcher (`ResponsiveShellRouter`).
 *
 * - Keeps the Desktop `AppShell` 100% intact and untouched.
 * - Detects narrow/mobile viewports (`max-width: 820px`) or explicit `?ui=mobile` / `?ui=desktop`
 *   query overrides and dynamically lazy-loads the standalone `MobileAppShell` bundle ONLY when needed.
 * - Preserves live WebGL scene state across viewport resizes via `BookStudio.reattachContainer`.
 */
import { Suspense, lazy, useEffect, useState } from 'react';
import { AppShell } from './AppShell';

const MOBILE_MEDIA_QUERY = '(max-width: 820px)';

const LazyMobileAppShell = lazy(() => import('./mobile/MobileAppShell'));

function readUrlUiOverride(): 'mobile' | 'desktop' | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const val = params.get('ui');
    if (val === 'mobile' || val === 'desktop') return val;
  } catch {
    /* ignore */
  }
  return null;
}

function getInitialIsNarrow(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function MobileLoadingFallback() {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        background: '#131720',
        color: '#9aa4b6',
        fontFamily: 'var(--sans)',
        fontSize: 13,
      }}
    >
      <img src="./favicon.svg" alt="openMockup" width={36} height={36} />
      <span>openMockup</span>
    </div>
  );
}

export function ResponsiveShellRouter() {
  const [isNarrow, setIsNarrow] = useState<boolean>(getInitialIsNarrow);
  const [manualOverride, setManualOverride] = useState<'mobile' | 'desktop' | null>(readUrlUiOverride);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsNarrow(e.matches);
    setIsNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const useMobileShell =
    manualOverride === 'mobile' ? true : manualOverride === 'desktop' ? false : isNarrow;

  if (!useMobileShell) {
    return <AppShell />;
  }

  return (
    <Suspense fallback={<MobileLoadingFallback />}>
      <LazyMobileAppShell onSwitchToDesktop={() => setManualOverride('desktop')} />
    </Suspense>
  );
}
