import { Suspense, lazy, useState } from 'react';
import { Link } from 'react-router-dom';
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

  const hasSocials = Boolean(social.facebook || social.instagram || social.tiktok);

  return (
    <>
      <footer className="mt-12 border-t border-neutral-200 bg-neutral-50 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            {/* Columna 1: Marca */}
            <div className="space-y-3">
              <Link to="/" className="inline-flex items-center gap-2.5">
                {tenant.branding.brandMode === 'personal' ? (
                  <>
                    {tenant.branding.avatarUrl ? (
                      <img
                        src={tenant.branding.avatarUrl}
                        alt={tenant.branding.displayName || tenant.name}
                        loading="lazy"
                        decoding="async"
                        className="h-10 w-10 rounded-full object-cover ring-1 ring-neutral-200 dark:ring-white/15"
                      />
                    ) : (
                      <span
                        className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: primary }}
                      >
                        {(tenant.branding.displayName || tenant.name).slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <span className="leading-tight">
                      <span className="block text-base font-bold text-neutral-900 dark:text-neutral-100">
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
                  <img
                    src={tenant.logoUrl}
                    alt={tenant.name}
                    loading="lazy"
                    decoding="async"
                    className="h-10 w-auto object-contain"
                  />
                ) : (
                  <span className="text-lg font-bold tracking-tight" style={{ color: primary }}>
                    {tenant.name}
                  </span>
                )}
              </Link>
              {tenant.branding.brandMode !== 'personal' && tenant.branding.tagline && (
                <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                  {tenant.branding.tagline}
                </p>
              )}
              <p className="text-xs text-neutral-400 dark:text-neutral-500">
                © {year} {tenant.branding.brandMode === 'personal' ? tenant.branding.displayName || tenant.name : tenant.name}
              </p>
            </div>

            {/* Columna 2: Atención al cliente y Horario laboral */}
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-900 dark:text-neutral-100">
                Atención al cliente
              </h2>
              <div className="mt-3 space-y-2.5 text-sm">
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

            {/* Columna 3: Síguenos */}
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-900 dark:text-neutral-100">
                Síguenos
              </h2>
              {hasSocials ? (
                <div className="mt-3 flex items-center gap-2.5">
                  {social.facebook && (
                    <a
                      href={social.facebook}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Facebook de ${tenant.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 transition hover:border-neutral-900 hover:text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-white dark:hover:text-white"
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
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 transition hover:border-neutral-900 hover:text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-white dark:hover:text-white"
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
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 transition hover:border-neutral-900 hover:text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-white dark:hover:text-white"
                    >
                      <TikTokIcon />
                    </a>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-xs text-neutral-400 dark:text-neutral-500">
                  Próximamente en redes sociales.
                </p>
              )}

              <div className="mt-4 space-y-2.5">
                {whatsappHref && (
                  <p>
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-green-700 hover:text-green-800 hover:underline dark:text-green-400 dark:hover:text-green-300"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      <span>Escríbenos por WhatsApp</span>
                    </a>
                  </p>
                )}

                <p>
                  <button
                    type="button"
                    onClick={() => setFeedbackOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 transition hover:text-neutral-950 hover:underline dark:text-neutral-300 dark:hover:text-white"
                  >
                    <span>Danos tu opinión o reporta un error</span>
                  </button>
                </p>
              </div>
            </div>
          </div>

          {/* Barra inferior */}
          <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-neutral-200 pt-5 text-xs text-neutral-400 dark:border-neutral-800 dark:text-neutral-500 sm:flex-row">
            <div className="text-center sm:text-left">
              <p>
                © {year}{' '}
                {tenant.branding.brandMode === 'personal'
                  ? tenant.branding.displayName || tenant.name
                  : tenant.name}
                . Todos los derechos reservados.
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

      {/* Botón flotante discreto de WhatsApp */}
      {whatsappHref && (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Contactar a ${tenant.name} por WhatsApp`}
          title="Escríbenos por WhatsApp"
          className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-green-600 text-white shadow-lg transition hover:scale-105 hover:bg-green-700"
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
