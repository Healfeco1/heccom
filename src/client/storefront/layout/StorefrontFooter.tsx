import { Suspense, lazy, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { PublicTenant } from '../../core/store';

const FeedbackModal = lazy(() => import('../feedback/FeedbackModal'));

interface StorefrontFooterProps {
  tenant: PublicTenant | null;
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
      <path d="M13.5 21v-8.2h2.8l.4-3.2h-3.2V7.6c0-.9.3-1.6 1.6-1.6h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.4H7.5v3.2h2.7V21h3.3z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
      <path d="M19.3 7.5a4.8 4.8 0 01-3.3-1.4V15a5.5 5.5 0 11-4.8-5.4v2.9a2.7 2.7 0 102 2.6V3h2.8a4.8 4.8 0 003.3 3.9v.6z" />
    </svg>
  );
}

function WhatsAppIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12.04 2a9.94 9.94 0 00-8.57 15l-1.15 4.2 4.31-1.13A9.96 9.96 0 1012.04 2zm5.82 14.13c-.24.68-1.41 1.3-1.95 1.38-.5.07-1.13.1-1.83-.12-.42-.13-.97-.31-1.66-.61-2.92-1.26-4.82-4.2-4.96-4.39-.14-.2-1.18-1.57-1.18-3s.75-2.13 1.01-2.42c.27-.29.58-.36.78-.36h.56c.18 0 .42-.07.66.5.24.58.83 2.01.9 2.16.07.15.12.32.02.51-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.26 1.63 2.04 1.12 1 2.07 1.31 2.36 1.46.29.15.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.66-.15.27.1 1.7.8 1.99.95.29.15.49.22.56.34.07.12.07.7-.17 1.38z" />
    </svg>
  );
}

export function StorefrontFooter({ tenant }: StorefrontFooterProps) {
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [supportAccordionOpen, setSupportAccordionOpen] = useState(false);
  const { pathname } = useLocation();
  const isPdpRoute = pathname.startsWith('/p/');

  if (!tenant) return null;

  const year = new Date().getFullYear();
  const primary = tenant.branding.primaryColor ?? '#111827';
  const footerConfig = tenant.footerConfig;
  const social = footerConfig?.social_links ?? {};
  const businessHours = footerConfig?.business_hours ?? [];
  const contactEmail = footerConfig?.contact_email;
  const cleanWhatsApp = tenant.whatsappPhone?.replace(/[^\d]/g, '') ?? '';
  const whatsappHref = cleanWhatsApp
    ? `https://wa.me/${cleanWhatsApp}?text=${encodeURIComponent(`Hola ${tenant.name}, tengo una consulta.`)}`
    : null;

  const hasSocials = Boolean(social.facebook || social.instagram || social.tiktok || whatsappHref);

  return (
    <>
      <footer className="mt-12 border-t border-neutral-200 bg-neutral-50 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
        <div className="mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-6 md:py-10">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-8">
            {/* Columna 1: Marca (sin copyright duplicado; compacto y centrado en móvil) */}
            <div className="flex flex-col items-center space-y-2 text-center md:items-start md:space-y-3 md:text-left">
              <Link to="/" className="inline-flex items-center gap-2.5">
                {tenant.branding.brandMode === 'personal' ? (
                  <>
                    {tenant.branding.avatarUrl ? (
                      <img
                        src={tenant.branding.avatarUrl}
                        alt={tenant.branding.displayName || tenant.name}
                        loading="lazy"
                        decoding="async"
                        className="h-9 w-9 rounded-full object-cover ring-1 ring-neutral-200 dark:ring-white/15 md:h-10 md:w-10"
                      />
                    ) : (
                      <span
                        className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white md:h-10 md:w-10"
                        style={{ backgroundColor: primary }}
                      >
                        {(tenant.branding.displayName || tenant.name).slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <span className="leading-tight text-left">
                      <span className="block text-sm font-bold text-neutral-900 dark:text-neutral-100 md:text-base">
                        {tenant.branding.displayName || tenant.name}
                      </span>
                      {tenant.branding.tagline && (
                        <span className="block text-xs text-neutral-500 dark:text-neutral-400">
                          {tenant.branding.tagline}
                        </span>
                      )}
                    </span>
                  </>
                ) : tenant.logoUrl ? (
                  tenant.logoDarkUrl ? (
                    <>
                      <img
                        src={tenant.logoUrl}
                        alt={tenant.name}
                        loading="lazy"
                        decoding="async"
                        className="h-8 w-auto object-contain dark:hidden md:h-10"
                      />
                      <img
                        src={tenant.logoDarkUrl}
                        alt={tenant.name}
                        loading="lazy"
                        decoding="async"
                        className="hidden h-8 w-auto object-contain dark:block md:h-10"
                      />
                    </>
                  ) : (
                    <span className="inline-flex items-center transition-colors dark:rounded-lg dark:bg-white/90 dark:px-2.5 dark:py-1">
                      <img
                        src={tenant.logoUrl}
                        alt={tenant.name}
                        loading="lazy"
                        decoding="async"
                        className="h-8 w-auto object-contain md:h-10"
                      />
                    </span>
                  )
                ) : (
                  <span className="text-base font-bold tracking-tight md:text-lg" style={{ color: primary }}>
                    {tenant.name}
                  </span>
                )}
              </Link>
              {tenant.branding.brandMode !== 'personal' && tenant.branding.tagline && (
                <p className="max-w-xs text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                  {tenant.branding.tagline}
                </p>
              )}
            </div>

            {/* Columna 2: Atención al cliente (Acordeón en móvil, siempre abierto en desktop) */}
            <div className="border-y border-neutral-200/80 py-2 dark:border-neutral-800 md:border-none md:py-0">
              <button
                type="button"
                onClick={() => setSupportAccordionOpen((v) => !v)}
                aria-expanded={supportAccordionOpen}
                className="flex min-h-[44px] w-full items-center justify-between rounded-lg px-1 text-left md:hidden"
              >
                <span className="text-xs font-semibold uppercase tracking-wider text-neutral-900 dark:text-neutral-100">
                  Atención al cliente
                </span>
                <svg
                  className={`h-4 w-4 text-neutral-500 transition-transform duration-200 ${
                    supportAccordionOpen ? 'rotate-180' : ''
                  }`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              <h2 className="hidden text-xs font-semibold uppercase tracking-wider text-neutral-900 dark:text-neutral-100 md:block">
                Atención al cliente
              </h2>

              <div
                className={`${
                  supportAccordionOpen ? 'block pb-3 pt-1' : 'hidden'
                } space-y-2.5 text-sm md:mt-3 md:block md:p-0`}
              >
                {businessHours.length > 0 && (
                  <div className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                    <p className="font-semibold text-neutral-800 dark:text-neutral-200">
                      Horario laboral
                    </p>
                    {businessHours.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                )}

                {contactEmail && (
                  <p>
                    <a
                      href={`mailto:${contactEmail}`}
                      className="text-xs font-medium text-neutral-700 hover:text-neutral-900 hover:underline dark:text-neutral-300 dark:hover:text-white"
                    >
                      {contactEmail}
                    </a>
                  </p>
                )}
              </div>
            </div>

            {/* Columna 3: Síguenos (fila compacta con Facebook, Instagram, TikTok y WhatsApp) */}
            <div className="flex flex-col items-center text-center md:items-start md:text-left">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-900 dark:text-neutral-100">
                Síguenos
              </h2>
              {hasSocials ? (
                <div className="mt-3 flex items-center justify-center gap-2.5 md:justify-start">
                  {social.facebook && (
                    <a
                      href={social.facebook}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Facebook de ${tenant.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 transition hover:border-neutral-900 hover:text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-white dark:hover:text-white"
                    >
                      <FacebookIcon />
                    </a>
                  )}
                  {social.instagram && (
                    <a
                      href={social.instagram}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Instagram de ${tenant.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 transition hover:border-neutral-900 hover:text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-white dark:hover:text-white"
                    >
                      <InstagramIcon />
                    </a>
                  )}
                  {social.tiktok && (
                    <a
                      href={social.tiktok}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`TikTok de ${tenant.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 transition hover:border-neutral-900 hover:text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-white dark:hover:text-white"
                    >
                      <TikTokIcon />
                    </a>
                  )}
                  {whatsappHref && (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`WhatsApp de ${tenant.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-green-200 bg-green-50 text-green-700 transition hover:border-green-600 hover:bg-green-600 hover:text-white dark:border-green-900/60 dark:bg-green-950/50 dark:text-green-400 dark:hover:bg-green-600 dark:hover:text-white"
                    >
                      <WhatsAppIcon className="h-5 w-5" />
                    </a>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-xs text-neutral-400 dark:text-neutral-500">
                  Próximamente en redes sociales.
                </p>
              )}

              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setFeedbackOpen(true)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-neutral-700 transition hover:text-neutral-950 hover:underline dark:text-neutral-300 dark:hover:text-white"
                >
                  <span>Danos tu opinión o reporta un error</span>
                </button>
              </div>
            </div>
          </div>

          {/* Barra inferior (único copyright) */}
          <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-neutral-200 pt-5 text-xs text-neutral-400 dark:border-neutral-800 dark:text-neutral-500 sm:flex-row md:mt-10">
            <div className="text-center sm:text-left">
              <p>
                {`© ${year} ${
                  tenant.branding.brandMode === 'personal'
                    ? tenant.branding.displayName || tenant.name
                    : tenant.name
                }. Todos los derechos reservados.`}
              </p>
              {tenant.branding.distributorDisclaimer && (
                <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  {tenant.branding.distributorDisclaimer}
                </p>
              )}
            </div>
            <p>Powered by Heccom</p>
          </div>
        </div>
      </footer>

      {/* Botón flotante discreto de WhatsApp (en PDP móvil sube por encima del Sticky Add to Cart) */}
      {whatsappHref && (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Contactar a ${tenant.name} por WhatsApp`}
          title="Escríbenos por WhatsApp"
          className={`fixed right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-green-600 text-white shadow-lg transition hover:scale-105 hover:bg-green-700 md:bottom-5 md:right-5 ${
            isPdpRoute ? 'bottom-24' : 'bottom-5'
          }`}
        >
          <WhatsAppIcon className="h-6 w-6" />
        </a>
      )}

      {/* Modal lazy de Feedback y Reporte de Errores */}
      {feedbackOpen && (
        <Suspense fallback={null}>
          <FeedbackModal
            open={feedbackOpen}
            onClose={() => setFeedbackOpen(false)}
            brandPrimary={primary}
          />
        </Suspense>
      )}
    </>
  );
}
