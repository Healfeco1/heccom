import { useState, type ReactNode } from 'react';

export interface AccordionSectionItem {
  id: string;
  title: string;
  content: ReactNode;
  defaultOpenDesktop?: boolean;
}

interface PdpAccordionProps {
  sections: AccordionSectionItem[];
}

function ChevronDownIcon({ open }: { open: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={`h-5 w-5 flex-none text-neutral-500 transition-transform duration-200 dark:text-neutral-400 ${
        open ? 'rotate-180' : ''
      }`}
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function isDesktopViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(min-width: 768px)').matches;
}

/**
 * Acordeón reutilizable del PDP (Descripción, y extensible a Detalles / Cuidados, Envíos, etc.).
 * Cerrado por defecto en móvil; en desktop respeta `defaultOpenDesktop`.
 */
export function PdpAccordion({ sections }: PdpAccordionProps) {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() => {
    const desktop = isDesktopViewport();
    const initial: Record<string, boolean> = {};
    for (const section of sections) {
      initial[section.id] = Boolean(desktop && section.defaultOpenDesktop);
    }
    return initial;
  });

  if (sections.length === 0) return null;

  const toggle = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
      {sections.map((section) => {
        const isOpen = Boolean(openIds[section.id]);
        const panelId = `pdp-accordion-panel-${section.id}`;
        const headerId = `pdp-accordion-header-${section.id}`;

        return (
          <div key={section.id}>
            <h3>
              <button
                id={headerId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggle(section.id)}
                className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-neutral-900 transition hover:text-neutral-700 dark:text-neutral-100 dark:hover:text-neutral-300"
              >
                <span>{section.title}</span>
                <ChevronDownIcon open={isOpen} />
              </button>
            </h3>

            <div
              id={panelId}
              role="region"
              aria-labelledby={headerId}
              className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
              }`}
            >
              <div className="overflow-hidden">
                <div className="pb-4 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                  {section.content}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
