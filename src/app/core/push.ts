import { computed, inject, Injectable, isDevMode, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { SupabaseService } from './supabase';

export type PushStatus =
  | 'dev' // in sviluppo il service worker è spento
  | 'install-ios' // iPhone/iPad: serve prima "Aggiungi alla schermata Home"
  | 'unsupported' // browser senza notifiche push
  | 'denied' // l'utente le ha bloccate
  | 'on'
  | 'off';

/** Notifiche push: iscrizione del dispositivo e salvataggio su Supabase */
@Injectable({ providedIn: 'root' })
export class PushService {
  private swPush = inject(SwPush);
  private supabase = inject(SupabaseService).client;

  private readonly permission = signal<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default',
  );
  private readonly swSubscribed = toSignal(this.swPush.subscription.pipe(map((s) => !!s)), { initialValue: false });
  /** Appena attivate da qui le diamo per attive, senza aspettare l'aggiornamento del service worker */
  private readonly justEnabled = signal<boolean | null>(null);
  private readonly subscribed = computed(() => this.justEnabled() ?? this.swSubscribed());

  readonly status = computed<PushStatus>(() => {
    if (isDevMode()) return 'dev';
    if (isIos() && !isStandalone()) return 'install-ios';
    if (!this.swPush.isEnabled || typeof Notification === 'undefined') return 'unsupported';
    if (this.permission() === 'denied') return 'denied';
    return this.subscribed() ? 'on' : 'off';
  });

  /** Chiede il permesso e registra questo dispositivo */
  async enable(): Promise<void> {
    const sub = await this.swPush.requestSubscription({ serverPublicKey: environment.vapidPublicKey });
    this.permission.set(Notification.permission);
    await this.save(sub);
    this.justEnabled.set(true);
  }

  /** Spegne le notifiche su questo dispositivo */
  async disable(): Promise<void> {
    await this.forgetDevice();
    await this.swPush.unsubscribe();
    this.justEnabled.set(false);
  }

  /**
   * Dopo il login: se questo dispositivo era già iscritto (anche da un altro
   * utente), lo associa all'utente che è entrato ora.
   */
  async resync(): Promise<void> {
    if (!this.swPush.isEnabled) return;
    const sub = await firstValueFrom(this.swPush.subscription);
    if (sub) await this.save(sub);
  }

  /** Prima del logout: questo dispositivo smette di ricevere le notifiche dell'utente */
  async forgetDevice(): Promise<void> {
    if (!this.swPush.isEnabled) return;
    const sub = await firstValueFrom(this.swPush.subscription);
    if (sub) await this.supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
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

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
