import { computed, inject, Injectable, signal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase';

// Lo stesso "cassetto" usato da public/rm-sw.js per il numerino sull'icona
const BADGE_CACHE = 'rm-badge';
const BADGE_KEY = '/__badge';

/**
 * Match non letti: il numerino sulla voce Match e sull'icona dell'app.
 * Si aggiorna da solo quando arrivano match o messaggi (realtime) e quando
 * l'app torna in primo piano.
 */
@Injectable({ providedIn: 'root' })
export class UnreadService {
  private supabase = inject(SupabaseService).client;

  readonly ids = signal<ReadonlySet<string>>(new Set());
  readonly count = computed(() => this.ids().size);

  private userId: string | null = null;
  private channel: RealtimeChannel | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.userId) this.refresh();
    });
  }

  /** Dopo il login: primo conteggio e ascolto in tempo reale */
  start(userId: string) {
    if (this.userId === userId) return;
    this.stop();
    this.userId = userId;
    this.refresh();

    this.channel = this.supabase
      .channel(`unread-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => this.scheduleRefresh())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'matches' }, () => this.scheduleRefresh())
      .subscribe();
  }

  /** Al logout: smette di ascoltare e azzera il numerino */
  stop() {
    if (this.channel) this.supabase.removeChannel(this.channel);
    this.channel = null;
    this.userId = null;
    this.ids.set(new Set());
    setBadge(0);
  }

  async refresh(): Promise<void> {
    if (!this.userId) return;
    const { data, error } = await this.supabase.rpc('my_unread_matches');
    if (error) return;
    const ids = new Set((data ?? []) as string[]);
    this.ids.set(ids);
    await setBadge(ids.size);
  }

  /**
   * Sono dentro la chat di questo match: la segno come letta e dico al server
   * che la sto guardando per i prossimi 30 secondi (niente notifiche dei messaggi).
   * La chat lo ripete ogni 15 secondi finché resta aperta.
   */
  async markRead(matchId: string): Promise<void> {
    if (!this.userId) return;
    if (this.ids().has(matchId)) {
      const next = new Set(this.ids());
      next.delete(matchId);
      this.ids.set(next);
      setBadge(next.size);
    }
    const now = Date.now();
    await this.supabase.from('match_reads').upsert(
      {
        match_id: matchId,
        profile_id: this.userId,
        last_read_at: new Date(now).toISOString(),
        active_until: new Date(now + 30_000).toISOString(),
      },
      { onConflict: 'match_id,profile_id' },
    );
  }

  /** Sono uscito dalla chat (o ho messo l'app in background): le notifiche ripartono subito */
  async leaveChat(matchId: string): Promise<void> {
    if (!this.userId) return;
    await this.supabase
      .from('match_reads')
      .update({ active_until: null })
      .eq('match_id', matchId)
      .eq('profile_id', this.userId);
  }

  /** Raggruppa più eventi ravvicinati in un solo aggiornamento */
  private scheduleRefresh() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.refresh(), 500);
  }
}

/** Numerino sull'icona dell'app (dove il sistema lo supporta) */
async function setBadge(count: number): Promise<void> {
  try {
    const cache = await caches.open(BADGE_CACHE);
    await cache.put(BADGE_KEY, new Response(String(count)));
  } catch {
    // Cache API non disponibile: pazienza
  }
  try {
    if ('setAppBadge' in navigator) {
      if (count > 0) await navigator.setAppBadge(count);
      else await navigator.clearAppBadge();
    }
  } catch {
    // Badge non supportato (es. sito non installato): pazienza
  }
}
