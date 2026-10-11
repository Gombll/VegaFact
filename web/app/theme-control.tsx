'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

type Theme = 'system' | 'light' | 'dark';
const themeChangeEvent = 'vegafact-theme-change';

function subscribeTheme(notify: () => void) {
  window.addEventListener('storage', notify);
  window.addEventListener(themeChangeEvent, notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener(themeChangeEvent, notify);
  };
}

function getThemeSnapshot(): Theme {
  try {
    return readTheme(window.localStorage.getItem('vegafact-theme'));
  } catch {
    return 'system';
  }
}

function readTheme(value: string | null): Theme {
  return value === 'light' || value === 'dark' ? value : 'system';
}

function applyTheme(theme: Theme, systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle('dark', theme === 'dark' || (theme === 'system' && systemDark));
}

function useTheme() {
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, () => 'system');
  const systemDark = useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
    () => false,
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    let saved: Theme = 'system';
    try {
      saved = readTheme(window.localStorage.getItem('vegafact-theme'));
    } catch {}
    applyTheme(saved, media.matches);

    function syncSystemTheme(event: MediaQueryListEvent) {
      if (document.documentElement.dataset.theme === 'system') {
        applyTheme('system', event.matches);
        window.dispatchEvent(new Event(themeChangeEvent));
      }
    }

    media.addEventListener('change', syncSystemTheme);
    return () => media.removeEventListener('change', syncSystemTheme);
  }, []);

  function changeTheme(value: string) {
    const next = readTheme(value);
    try {
      window.localStorage.setItem('vegafact-theme', next);
    } catch {}
    applyTheme(next);
    window.dispatchEvent(new Event(themeChangeEvent));
  }

  return { theme, isDark: theme === 'dark' || (theme === 'system' && systemDark), changeTheme };
}

export function ThemeControl({ className = '' }: { className?: string }) {
  const { theme, changeTheme } = useTheme();
  const Icon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;

  return (
    <label className={`theme-control ${className}`.trim()}>
      <Icon aria-hidden="true" size={16} />
      <select aria-label="Apariencia" value={theme} onChange={(event) => changeTheme(event.currentTarget.value)}>
        <option value="system">Sistema</option>
        <option value="light">Claro</option>
        <option value="dark">Oscuro</option>
      </select>
    </label>
  );
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { isDark, changeTheme } = useTheme();
  const nextTheme = isDark ? 'light' : 'dark';

  return (
    <button
      type="button"
      className={`theme-toggle ${className}`.trim()}
      aria-label={`Cambiar a tema ${isDark ? 'claro' : 'oscuro'}`}
      aria-pressed={isDark}
      title={`Cambiar a tema ${isDark ? 'claro' : 'oscuro'}`}
      onClick={() => changeTheme(nextTheme)}
    >
      <span className="theme-toggle__track" aria-hidden="true">
        <span className={`theme-toggle__thumb${isDark ? ' is-dark' : ''}`} />
        <Sun className="theme-toggle__sun" size={16} />
        <Moon className="theme-toggle__moon" size={16} />
      </span>
    </button>
  );
}
