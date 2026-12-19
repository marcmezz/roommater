import { computed, inject, Injectable, isDevMode, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { SupabaseService } from './supabase';

export type PushStatus =
  | 'dev' // in sviluppo il service worker è spento
  | 'install-ios' // iPhone/iPad: serve prima "Aggiungi alla schermata Home"
  | 'unsupported' // browser senza notifiche push
  | 'denied' // l'utente le ha bloccate
  | 'on'
  | 'off';

/** Quanto aspettiamo al massimo che il service worker sia pronto */
const SW_READY_TIMEOUT_MS = 15_000;

/**
 * Notifiche push: iscrizione del dispositivo e salvataggio su Supabase.
 *
 * Parla direttamente con il browser (navigator.serviceWorker e PushManager)
 * invece di usare SwPush di Angular: SwPush aspetta che il service worker
 * "controlli" la pagina, e su Android al primo avvio può restare appeso.
 */
@Injectable({ providedIn: 'root' })
export class PushService {
  private supabase = inject(SupabaseService).client;

  private readonly permission = signal<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default',
  );
  private readonly subscribed = signal(false);

  readonly status = computed<PushStatus>(() => {
    if (isDevMode()) return 'dev';
    if (isIos() && !isStandalone()) return 'install-ios';
    if (!supportsPush()) return 'unsupported';
    if (this.permission() === 'denied') return 'denied';
    return this.subscribed() ? 'on' : 'off';
  });

  constructor() {
    // Stato iniziale: questo dispositivo è già iscritto?
    if (!isDevMode() && supportsPush()) {
      this.currentSubscription()
        .then((sub) => this.subscribed.set(!!sub))
        .catch(() => undefined);
    }
  }

  /** Chiede il permesso e registra questo dispositivo */
  async enable(): Promise<void> {
    // 1. Il permesso, esplicitamente: così il popup compare sempre
    const permission = await Notification.requestPermission();
    this.permission.set(permission);
    if (permission !== 'granted') {
      throw new Error(permission === 'denied' ? 'permesso negato' : 'permesso non concesso');
    }

    // 2. Il service worker, senza aspettare all'infinito
    const registration = await this.readyRegistration();

    // 3. L'iscrizione (riusiamo quella esistente, se c'è)
    let sub = await registration.pushManager.getSubscription();
    if (!sub) {
      try {
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToBytes(environment.vapidPublicKey),
        });
      } catch (err) {
        // Tipico su Wi-Fi aziendali o pubbliche che bloccano il servizio push di Google
        if (err instanceof Error && (err.name === 'AbortError' || /push service/i.test(err.message))) {
          throw new Error(
            'non riesco a collegarmi al servizio notifiche. Se sei su una rete Wi-Fi aziendale o pubblica, prova con i dati mobili.',
          );
        }
        throw err;
      }
    }

    // 4. Su Supabase
    await this.save(sub);
    this.subscribed.set(true);
  }

  /** Spegne le notifiche su questo dispositivo */
  async disable(): Promise<void> {
    const sub = await this.currentSubscription();
    if (sub) {
      await this.supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
    }
    this.subscribed.set(false);
  }

  /**
   * Dopo il login: se questo dispositivo era già iscritto (anche da un altro
   * utente), lo associa all'utente che è entrato ora.
   */
  async resync(): Promise<void> {
    const sub = await this.currentSubscription();
    this.subscribed.set(!!sub);
    if (sub) await this.save(sub);
  }

  /** Prima del logout: questo dispositivo smette di ricevere le notifiche dell'utente */
  async forgetDevice(): Promise<void> {
    const sub = await this.currentSubscription();
    if (sub) await this.supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  }

  /** Account eliminato: questo dispositivo smette proprio di ricevere notifiche */
  async unsubscribeDevice(): Promise<void> {
    try {
      const sub = await this.currentSubscription();
      await sub?.unsubscribe();
    } catch {
      // pazienza: lato server l'iscrizione è già sparita insieme all'account
    }
  }

  private async currentSubscription(): Promise<PushSubscription | null> {
    if (isDevMode() || !supportsPush()) return null;
    const registration = await navigator.serviceWorker.getRegistration();
    return registration ? registration.pushManager.getSubscription() : null;
  }

  /** Il service worker attivo, o un errore chiaro se non arriva in tempo */
  private readyRegistration(): Promise<ServiceWorkerRegistration> {
    return Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('il servizio notifiche non è ancora pronto: chiudi e riapri l\'app, poi riprova')),
          SW_READY_TIMEOUT_MS,
        ),
      ),
    ]);
  }

  private async save(sub: PushSubscription): Promise<void> {
    const json = sub.toJSON();
    const { error } = await this.supabase.rpc('save_push_subscription', {
      p_endpoint: json.endpoint,
      p_p256dh: json.keys?.['p256dh'],
      p_auth: json.keys?.['auth'],
      p_user_agent: navigator.userAgent,
    });
    if (error) throw error;
  }
}

function supportsPush(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** La chiave pubblica VAPID (base64url) nel formato che vuole il browser */
function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
