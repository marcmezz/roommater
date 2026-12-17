import { inject, Injectable } from '@angular/core';
import { AuthService } from './auth';
import { House, HouseRules } from './house';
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
}

/** Card vista dalla casa: un cercatore */
export interface SeekerCard {
  kind: 'seeker';
  seeker: Profile;
  sharedInterests: string[];
  affinity: number;
}

export type FeedCard = HouseCard | SeekerCard;

@Injectable({ providedIn: 'root' })
export class FeedService {
  private supabase = inject(SupabaseService).client;
  private auth = inject(AuthService);

  /** Case da mostrare al cercatore loggato */
  async seekerFeed(me: Profile): Promise<HouseCard[]> {
    const { data, error } = await this.supabase.rpc('get_seeker_feed', { p_limit: 20 });
    if (error) throw error;
    const houses = (data ?? []) as House[];
    if (houses.length === 0) return [];

    const ids = houses.map((h) => h.id);
    const [members, zones] = await Promise.all([this.housematesOf(ids), this.zoneNames()]);

    return houses.map((house) => {
      const housemates = members.get(house.id) ?? [];
      return {
        kind: 'house' as const,
        house,
        zoneName: house.zone_id ? (zones.get(house.zone_id) ?? null) : null,
        housemates,
        ...affinityWithHouse(me, house, housemates),
      };
    });
  }

  /** Cercatori da mostrare a un coinquilino, per una sua casa */
  async houseFeed(houseId: string, me: Profile, house: House): Promise<SeekerCard[]> {
    const { data, error } = await this.supabase.rpc('get_house_feed', { p_house: houseId, p_limit: 20 });
    if (error) throw error;
    const seekers = (data ?? []) as Profile[];

    const members = (await this.housematesOf([houseId])).get(houseId) ?? [];
    return seekers.map((seeker) => ({
      kind: 'seeker' as const,
      seeker,
      ...affinityWithHouse(seeker, house, members.length ? members : [toHousemate(me)]),
    }));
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

/**
 * Affinità semplice, da 40% a 99%: conta gli interessi in comune e quanto le
 * abitudini del cercatore combaciano con le regole della casa e con i
 * coinquilini. Più avanti la sostituiremo con l'AI.
 */
export function affinityWithHouse(
  seeker: Pick<Profile, 'interests' | 'habits'>,
  house: Pick<House, 'house_rules'>,
  housemates: Housemate[],
): { sharedInterests: string[]; affinity: number } {
  const theirInterests = new Set(housemates.flatMap((h) => h.interests.map((i) => i.toLowerCase())));
  const sharedInterests = seeker.interests.filter((i) => theirInterests.has(i.toLowerCase()));

  let score = 0;
  let max = 0;

  // Interessi: fino a 3 in comune contano pieno
  max += 3;
  score += Math.min(sharedInterests.length, 3);

  // Regole della casa
  const rules: Partial<HouseRules> = house.house_rules ?? {};
  const h: Partial<Habits> = seeker.habits ?? {};
  if (rules.fumo !== undefined && h.fumo !== undefined) {
    max += 2;
    if (!h.fumo || rules.fumo) score += 2;
  }
  if (rules.animali !== undefined && h.animali !== undefined) {
    max += 2;
    if (!h.animali || rules.animali) score += 2;
  }
  if (rules.ospiti && h.ospiti) {
    max += 1;
    if (rules.ospiti === h.ospiti) score += 1;
  }

  // Abitudini dei coinquilini
  for (const mate of housemates) {
    if (mate.habits?.pulizia !== undefined && h.pulizia !== undefined) {
      max += 1;
      score += Math.max(0, 1 - Math.abs(mate.habits.pulizia - h.pulizia) / 2);
    }
    if (mate.habits?.orari && h.orari) {
      max += 1;
      if (mate.habits.orari === h.orari || mate.habits.orari === 'flessibile' || h.orari === 'flessibile') score += 1;
    }
  }

  const ratio = max > 0 ? score / max : 0.5;
  return { sharedInterests, affinity: Math.round(40 + ratio * 59) };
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
