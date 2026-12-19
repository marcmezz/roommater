import { ApplicationConfig, isDevMode, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    // Il service worker serve per le notifiche push e per installare l'app.
    // rm-sw.js (in public/) è quello di Angular più il numerino sull'icona.
    // In sviluppo (ng serve) è spento: si prova sulla versione pubblicata.
    // "Subito": l'app ha sempre aperta la connessione realtime, quindi non è
    // mai "tranquilla" e con l'attesa standard partirebbe solo dopo 30 secondi.
    provideServiceWorker('rm-sw.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerImmediately',
    }),
  ],
};
