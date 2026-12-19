import { computed, Injectable, signal } from '@angular/core';

/** L'evento che Chrome/Edge/Android lanciano quando l'app si può installare */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallMode =
  | 'installed' // già aperta dall'icona sulla Home
  | 'prompt' // Android/Chrome: possiamo aprire la finestra di installazione
  | 'ios' // iPhone/iPad: serve Condividi → Aggiungi alla schermata Home
  | 'manual'; // altri browser: dal menu del browser

const DISMISS_KEY = 'rm_install_dismissed_until';
const DISMISS_DAYS = 7;

/** Invito ad aggiungere Roommater alla schermata Home */
@Injectable({ providedIn: 'root' })
export class InstallService {
  private deferred = signal<BeforeInstallPromptEvent | null>(null);
  private installed = signal(isStandalone());
  private dismissedUntil = signal(readDismissed());

  readonly mode = computed<InstallMode>(() => {
    if (this.installed()) return 'installed';
    if (this.deferred()) return 'prompt';
    if (isIos()) return 'ios';
    return 'manual';
  });

  /** Il banner si mostra solo su telefono, se l'app non è installata e non l'hai chiuso di recente */
  readonly showBanner = computed(
    () =>
      isPhone() &&
      (this.mode() === 'prompt' || this.mode() === 'ios') &&
      Date.now() > this.dismissedUntil(),
  );

  constructor() {
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault(); // niente mini-banner del browser: usiamo il nostro
      this.deferred.set(event as BeforeInstallPromptEvent);
    });
    window.addEventListener('appinstalled', () => {
      this.installed.set(true);
      this.deferred.set(null);
    });
  }

  /** Android/Chrome: apre la finestra di installazione del sistema */
  async install(): Promise<boolean> {
    const event = this.deferred();
    if (!event) return false;
    await event.prompt();
    const { outcome } = await event.userChoice;
    this.deferred.set(null); // l'evento si può usare una volta sola
    return outcome === 'accepted';
  }

  /** "Non ora": il banner torna tra qualche giorno */
  dismiss() {
    const until = Date.now() + DISMISS_DAYS * 24 * 60 * 60 * 1000;
    this.dismissedUntil.set(until);
    try {
      localStorage.setItem(DISMISS_KEY, String(until));
    } catch {
      // localStorage non disponibile: il banner sparisce solo fino al prossimo avvio
    }
  }
}

function readDismissed(): number {
  try {
    return Number(localStorage.getItem(DISMISS_KEY)) || 0;
  } catch {
    return 0;
  }
}

function isStandalone(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isPhone(): boolean {
  return matchMedia('(pointer: coarse)').matches;
}
