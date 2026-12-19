import { inject, Injectable } from '@angular/core';
import { computeAffinity } from './affinity';
import { AuthService } from './auth';
import { House } from './house';
import { Habits, Profile } from './profile';
import { SupabaseService } from './supabase';

export type SwipeDirection = 'like' | 'pass';

/** Un coinquilino come appare nella card di una casa */
export interface Housemate {
  id: string;
  display_name: string;
  avatar_url: string | null;
  birth_date: string | null;
  occupation: string | null;
  interests: string[];
  habits: Partial<Habits>;
}

/** Card vista dal cercatore: una casa con i suoi coinquilini */
export interface HouseCard {
  kind: 'house';
  house: House;
  zoneName: string | null;
  housemates: Housemate[];
  sharedInterests: string[];
  affinity: number;
  reasons: string[];
  warnings: string[];
}

/** Card vista dalla casa: un cercatore */
export interface SeekerCard {
  kind: 'seeker';
  seeker: Profile;
  sharedInterests: string[];
  affinity: number;
  reasons: string[];
  warnings: string[];
  /** I coinquilini (escluso me) che hanno già bussato a questo cercatore */
  votes: string[];
}

export type FeedCard = HouseCard | SeekerCard;

/** Quante card chiediamo al database per volta (poi le ordiniamo per affinità) */
const FEED_SIZE = 50;

const byAffinity = (a: { affinity: number }, b: { affinity: number }) => b.affinity - a.affinity;

@Injectable({ providedIn: 'root' })
export class FeedService {
  private supabase = inject(SupabaseService).client;
  private auth = inject(AuthService);

  /** Case da mostrare al cercatore loggato */
  async seekerFeed(me: Profile): Promise<HouseCard[]> {
    // Ne prendiamo un po' di più e mostriamo prima le più compatibili
    const { data, error } = await this.supabase.rpc('get_seeker_feed', { p_limit: FEED_SIZE });
    if (error) throw error;
    const houses = (data ?? []) as House[];
    if (houses.length === 0) return [];

    const ids = houses.map((h) => h.id);
    const [members, zones] = await Promise.all([this.housematesOf(ids), this.zoneNames()]);

    return houses
      .map((house) => {
        const housemates = members.get(house.id) ?? [];
        return {
          kind: 'house' as const,
          house,
          zoneName: house.zone_id ? (zones.get(house.zone_id) ?? null) : null,
          housemates,
          ...computeAffinity(me, house, housemates, 'seeker'),
        };
      })
      .sort(byAffinity);
  }

  /** Cercatori da mostrare a un coinquilino, per una sua casa */
  async houseFeed(houseId: string, me: Profile, house: House): Promise<SeekerCard[]> {
    const { data, error } = await this.supabase.rpc('get_house_feed', { p_house: houseId, p_limit: FEED_SIZE });
    if (error) throw error;
    const seekers = (data ?? []) as Profile[];

    const members = (await this.housematesOf([houseId])).get(houseId) ?? [];
    const votes = await this.houseVotes(houseId, seekers.map((s) => s.id), me.id, members);
    return seekers
      .map((seeker) => ({
        kind: 'seeker' as const,
        seeker,
        votes: votes.get(seeker.id) ?? [],
        ...computeAffinity(seeker, house, members.length ? members : [toHousemate(me)], 'house'),
      }))
      .sort(byAffinity);
  }

  /** Per ogni cercatore: i nomi dei coinquilini (non io) che hanno già bussato */
  private async houseVotes(
    houseId: string,
    seekerIds: string[],
    myId: string,
    members: { id: string; display_name: string }[],
  ): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    if (seekerIds.length === 0 || members.length <= 1) return result;
    const { data, error } = await this.supabase
      .from('swipes')
      .select('seeker_id, actor_profile_id')
      .eq('house_id', houseId)
      .eq('actor', 'house')
      .eq('direction', 'like')
      .in('seeker_id', seekerIds);
    if (error) return result; // non indispensabile: la card si mostra lo stesso
    const names = new Map(members.map((m) => [m.id, m.display_name]));
    for (const row of data ?? []) {
      const name = names.get(row.actor_profile_id);
      if (!name || row.actor_profile_id === myId) continue;
      result.set(row.seeker_id, [...(result.get(row.seeker_id) ?? []), name]);
    }
    return result;
  }

  /**
   * Registra lo swipe. Se è un like e dall'altra parte c'era già un like,
   * il database crea il match da solo: qui controlliamo solo se esiste.
   */
  async swipe(params: {
    houseId: string;
    seekerId: string;
    actor: 'seeker' | 'house';
    direction: SwipeDirection;
  }): Promise<{ matchId: string | null }> {
    const user = this.auth.user();
    if (!user) throw new Error('Utente non autenticato');

    const { error } = await this.supabase.from('swipes').insert({
      house_id: params.houseId,
      seeker_id: params.seekerId,
      actor: params.actor,
      actor_profile_id: user.id,
      direction: params.direction,
    });
    // 23505 = swipe già registrato (doppio tocco): lo ignoriamo
    if (error && error.code !== '23505') throw error;

    if (params.direction === 'pass') return { matchId: null };

    const { data, error: matchError } = await this.supabase
      .from('matches')
      .select('id')
      .eq('house_id', params.houseId)
      .eq('seeker_id', params.seekerId)
      .maybeSingle();
    if (matchError) throw matchError;
    return { matchId: data?.id ?? null };
  }

  private async housematesOf(houseIds: string[]): Promise<Map<string, Housemate[]>> {
    const { data, error } = await this.supabase
      .from('house_members')
      .select('house_id, profiles(id, display_name, avatar_url, birth_date, occupation, interests, habits)')
      .in('house_id', houseIds)
      .returns<{ house_id: string; profiles: Housemate | null }[]>();
    if (error) throw error;

    const map = new Map<string, Housemate[]>();
    for (const row of data ?? []) {
      if (!row.profiles) continue;
      map.set(row.house_id, [...(map.get(row.house_id) ?? []), row.profiles]);
    }
    return map;
  }

  private zoneCache: Map<number, string> | null = null;

  private async zoneNames(): Promise<Map<number, string>> {
    if (this.zoneCache) return this.zoneCache;
    const { data, error } = await this.supabase.from('zones').select('id, name');
    if (error) throw error;
    this.zoneCache = new Map((data ?? []).map((z: { id: number; name: string }) => [z.id, z.name]));
    return this.zoneCache;
  }
}

function toHousemate(p: Profile): Housemate {
  return {
    id: p.id,
    display_name: p.display_name,
    avatar_url: p.avatar_url,
    birth_date: p.birth_date,
    occupation: p.occupation,
    interests: p.interests,
    habits: p.habits,
  };
}

/** Età da una data di nascita (yyyy-mm-dd) */
export function ageFrom(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const birth = new Date(birthDate);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (
    today.getMonth() < birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())
  ) {
    age--;
  }
  return age;
}
