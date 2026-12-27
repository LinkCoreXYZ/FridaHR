'use client';

import { useEffect, useState } from 'react';
import { cx } from '@/lib/client';

type ThemePreference = 'auto' | 'light' | 'dark';

function resolveTheme(preference: ThemePreference): 'light' | 'dark' {
  if (preference === 'auto') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return preference;
}

function applyTheme(preference: ThemePreference) {
  const resolved = resolveTheme(preference);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePreference = preference;
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [preference, setPreference] = useState<ThemePreference>('auto');

  useEffect(() => {
    const stored = window.localStorage.getItem('frida-theme') as ThemePreference | null;
    const initial: ThemePreference = stored === 'light' || stored === 'dark' || stored === 'auto' ? stored : 'auto';
    setPreference(initial);
    applyTheme(initial);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if ((window.localStorage.getItem('frida-theme') || 'auto') === 'auto') {
        applyTheme('auto');
      }
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  function choose(next: ThemePreference) {
    setPreference(next);
    window.localStorage.setItem('frida-theme', next);
    applyTheme(next);
  }

  return (
    <div className={cx('theme-toggle', compact && 'theme-toggle-compact')} role="group" aria-label="Theme">
      {(['auto', 'light', 'dark'] as const).map((option) => (
        <button
          key={option}
          type="button"
          className={cx('theme-toggle-btn', preference === option && 'active')}
          onClick={() => choose(option)}
        >
          {option === 'auto' ? 'Auto' : option === 'light' ? 'Light' : 'Dark'}
        </button>
      ))}
    </div>
  );
}
