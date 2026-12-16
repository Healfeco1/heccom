import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTheme, type ThemePreference } from './ThemeProvider';

function SunIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M12 3a6 6 0 009 9 9 9 0 11-9-9z" />
    </svg>
  );
}

function MonitorIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <rect width="20" height="14" x="2" y="3" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

const OPTIONS: Array<{ id: ThemePreference; label: string; icon: () => ReactElement }> = [
  { id: 'light', label: 'Claro', icon: SunIcon },
  { id: 'dark', label: 'Oscuro', icon: MoonIcon },
  { id: 'system', label: 'Sistema', icon: MonitorIcon },
];

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const currentOption = OPTIONS.find((o) => o.id === theme) ?? OPTIONS[2];
  const CurrentIcon = currentOption.icon;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Tema actual: ${currentOption.label}. Cambiar tema`}
        aria-expanded={open}
        title={`Tema: ${currentOption.label}`}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-300 bg-white text-neutral-800 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
      >
        <CurrentIcon />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Seleccionar tema"
          className="absolute right-0 top-full z-50 mt-2 w-36 overflow-hidden rounded-xl border border-neutral-200 bg-white p-1 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
        >
          {OPTIONS.map((option) => {
            const Icon = option.icon;
            const isSelected = theme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                onClick={() => {
                  setTheme(option.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                  isSelected
                    ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-white'
                    : 'text-neutral-600 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-800/60'
                }`}
              >
                <Icon />
                <span className="flex-1">{option.label}</span>
                {isSelected && <span aria-hidden="true">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Control directo de tema Claro / Oscuro para el Drawer móvil (sin dropdown flotante).
 * Al alternar, fija explícitamente `'light'` o `'dark'` en localStorage sobrescribiendo el tema del SO.
 */
export function MobileThemeSegmented() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  return (
    <div
      role="group"
      aria-label="Apariencia"
      className="grid grid-cols-2 gap-1.5 rounded-xl border border-neutral-200 bg-neutral-100 p-1 dark:border-neutral-700 dark:bg-neutral-900"
    >
      <button
        type="button"
        aria-pressed={!isDark}
        onClick={() => setTheme('light')}
        className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
          !isDark
            ? 'bg-white text-neutral-900 shadow-sm ring-1 ring-neutral-200'
            : 'bg-neutral-800/80 text-neutral-100 hover:bg-neutral-700 hover:text-white'
        }`}
      >
        <SunIcon />
        <span>Modo claro</span>
      </button>
      <button
        type="button"
        aria-pressed={isDark}
        onClick={() => setTheme('dark')}
        className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
          isDark
            ? 'bg-white text-neutral-950 shadow-sm'
            : 'text-neutral-700 hover:bg-white/70 hover:text-neutral-900'
        }`}
      >
        <MoonIcon />
        <span>Modo oscuro</span>
      </button>
    </div>
  );
}
