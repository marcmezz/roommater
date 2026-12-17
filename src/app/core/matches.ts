import { inject, Injectable } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';

export interface Message {
  id: number;
  match_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export interface Participant {
  id: string;
  display_name: string;
  avatar_url: string | null;
}

/** Un match visto dall'utente loggato */
export interface MatchSummary {
  id: string;
  created_at: string;
  house: { id: string; title: string; photos: string[] };
  seeker: Participant;
  housemates: Participant[];
  /** Io sono il cercatore di questo match? */
  iAmSeeker: boolean;
  /** Come chiamare "l'altra parte": i coinquilini se cerco, il cercatore se offro */
  title: string;
  lastMessage: Message | null;
}

interface MatchRow {
  id: string;
  created_at: string;
  house_id: string;
  houses: { id: string; title: string; photos: string[] } | null;
  seeker: Participant | null;
}

@Injectable({ providedIn: 'root' })
export class MatchesService {
  private supabase = inject(SupabaseService).client;
  private auth = inject(AuthService);

  /** Tutti i miei match, dal più recente (per ultimo messaggio) */
  async list(): Promise<MatchSummary[]> {
    const { data, error } = await this.supabase
      .from('matches')
      .select('id, created_at, house_id, houses(id, title, photos), seeker:profiles!matches_seeker_id_fkey(id, display_name, avatar_url)')
      .order('created_at', { ascending: false })
      .returns<MatchRow[]>();
    if (error) throw error;
    const rows = data ?? [];
    if (rows.length === 0) return [];

    const [mates, lastMessages] = await Promise.all([
      this.housematesOf(rows.map((r) => r.house_id)),
      this.lastMessagesOf(rows.map((r) => r.id)),
    ]);

    return rows
      .map((row) => this.toSummary(row, mates.get(row.house_id) ?? [], lastMessages.get(row.id) ?? null))
      .sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
  }

  /** Un singolo match (null se non esiste o non è mio: ci pensa la RLS) */
  async get(matchId: string): Promise<MatchSummary | null> {
    const { data, error } = await this.supabase
      .from('matches')
      .select('id, created_at, house_id, houses(id, title, photos), seeker:profiles!matches_seeker_id_fkey(id, display_name, avatar_url)')
      .eq('id', matchId)
      .maybeSingle<MatchRow>();
    if (error) throw error;
    if (!data) return null;

    const mates = await this.housematesOf([data.house_id]);
    return this.toSummary(data, mates.get(data.house_id) ?? [], null);
  }

  async messages(matchId: string): Promise<Message[]> {
    const { data, error } = await this.supabase
      .from('messages')
      .select('*')
      .eq('match_id', matchId)
      .order('created_at', { ascending: true })
      .limit(500)
      .returns<Message[]>();
    if (error) throw error;
    return data ?? [];
  }

  async send(matchId: string, body: string): Promise<Message> {
    const user = this.auth.user();
    if (!user) throw new Error('Utente non autenticato');

    const { data, error } = await this.supabase
      .from('messages')
      .insert({ match_id: matchId, sender_id: user.id, body })
      .select('*')
      .single<Message>();
    if (error) throw error;
    return data;
  }

  /**
   * Ascolta i nuovi messaggi del match in tempo reale.
   * Restituisce una funzione da chiamare per smettere di ascoltare.
   */
  listen(matchId: string, onMessage: (message: Message) => void): () => void {
    const channel: RealtimeChannel = this.supabase
      .channel(`match-${matchId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `match_id=eq.${matchId}` },
        (payload) => onMessage(payload.new as Message),
      )
      .subscribe();

    return () => {
      this.supabase.removeChannel(channel);
    };
  }

  private toSummary(row: MatchRow, housemates: Participant[], lastMessage: Message | null): MatchSummary {
    const me = this.auth.user()?.id;
    const seeker = row.seeker ?? { id: '', display_name: 'Utente', avatar_url: null };
    const iAmSeeker = seeker.id === me;
    const others = iAmSeeker ? housemates : [seeker];
    return {
      id: row.id,
      created_at: row.created_at,
      house: row.houses ?? { id: row.house_id, title: 'Casa', photos: [] },
      seeker,
      housemates,
      iAmSeeker,
      title: joinNames(others.map((p) => p.display_name)) || 'La casa',
      lastMessage,
    };
  }

  private async housematesOf(houseIds: string[]): Promise<Map<string, Participant[]>> {
    const { data, error } = await this.supabase
      .from('house_members')
      .select('house_id, profiles(id, display_name, avatar_url)')
      .in('house_id', [...new Set(houseIds)])
      .returns<{ house_id: string; profiles: Participant | null }[]>();
    if (error) throw error;

    const map = new Map<string, Participant[]>();
    for (const row of data ?? []) {
      if (row.profiles) map.set(row.house_id, [...(map.get(row.house_id) ?? []), row.profiles]);
    }
    return map;
  }

  private async lastMessagesOf(matchIds: string[]): Promise<Map<string, Message>> {
    const { data, error } = await this.supabase
      .from('messages')
      .select('*')
      .in('match_id', matchIds)
      .order('created_at', { ascending: false })
      .limit(300)
      .returns<Message[]>();
    if (error) throw error;

    const map = new Map<string, Message>();
    for (const m of data ?? []) {
      if (!map.has(m.match_id)) map.set(m.match_id, m);
    }
    return map;
  }
}

function sortKey(m: MatchSummary): string {
  return m.lastMessage?.created_at ?? m.created_at;
}

/** ["Giulia", "Pietro", "Anna"] → "Giulia, Pietro e Anna" */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}
