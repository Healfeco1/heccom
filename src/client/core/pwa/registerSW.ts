import { registerSW } from 'virtual:pwa-register';

export function initServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  registerSW({
    immediate: true,
    onOfflineReady() {
      console.info('[Heccom PWA] Aplicación lista para funcionar sin conexión');
    },
    onNeedRefresh() {
      console.info('[Heccom PWA] Nueva versión disponible');
    },
  });
}
