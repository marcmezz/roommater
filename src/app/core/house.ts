import { inject, Injectable } from '@angular/core';
import { AuthService } from './auth';
import { resizeImage } from './images';
import { SupabaseService } from './supabase';

export type RoomType = 'singola' | 'doppia';
export type SharedDinners = 'spesso' | 'a volte' | 'mai';

export interface HouseRules {
  fumo: boolean;
  animali: boolean;
  ospiti: 'raramente' | 'a volte' | 'spesso';
}

/** Come decide la casa: basta uno, maggioranza, tutti d'accordo */
export type VoteRule = 'any' | 'majority' | 'all';

export const VOTE_RULES: { value: VoteRule; label: string; hint: string }[] = [
  { value: 'any', label: 'Basta uno', hint: 'Il primo Busso! di un coinquilino vale per tutta la casa.' },
  { value: 'majority', label: 'Maggioranza', hint: 'Il match scatta quando ha bussato più della metà di voi.' },
  { value: 'all', label: 'Tutti', hint: 'Il match scatta solo se avete bussato tutti.' },
];

/** Quanti sì servono con questa regola e questi coinquilini iscritti */
export function votesNeeded(rule: VoteRule, members: number): number {
  if (members <= 1 || rule === 'any') return 1;
  return rule === 'all' ? members : Math.floor(members / 2) + 1;
}

export interface House {
  id: string;
  created_by: string;
  title: string;
  description: string | null;
  zone_id: number | null;
  address_hint: string | null;
  rent_monthly: number;
  bills_included: boolean;
  room_type: RoomType;
  available_from: string | null;
  shared_dinners: SharedDinners | null;
  house_rules: Partial<HouseRules>;
  photos: string[];
  is_active: boolean;
  vote_rule: VoteRule;
  created_at: string;
  updated_at: string;
}

export interface NewHouse {
  title: string;
  description: string | null;
  zoneId: number;
  addressHint: string | null;
  rentMonthly: number;
  billsIncluded: boolean;
  roomType: RoomType;
  availableFrom: string | null;
  sharedDinners: SharedDinners;
  rules: HouseRules;
  voteRule: VoteRule;
}

/** Una foto nel modulo: già caricata (url) oppure nuova (file da caricare) */
export type PhotoItem = { kind: 'existing'; url: string } | { kind: 'new'; file: File };

/** Un coinquilino, per gli elenchi */
export interface HouseMember {
  id: string;
  display_name: string;
  avatar_url: string | null;
  /** Chi ha creato la casa: l'unico che può eliminarla */
  is_admin: boolean;
}

const PHOTOS_BUCKET = 'house-photos';

@Injectable({ providedIn: 'root' })
export class HouseService {
  private supabase = inject(SupabaseService).client;
  private auth = inject(AuthService);

  /** Le case di cui l'utente loggato è coinquilino */
  async myHouses(): Promise<House[]> {
    const user = this.auth.user();
    if (!user) return [];

    const { data, error } = await this.supabase
      .from('houses')
      .select('*, house_members!inner(profile_id)')
      .eq('house_members.profile_id', user.id)
      .order('created_at', { ascending: false });
    if (error) throw error;

    // togliamo il campo di servizio della join
    return (data ?? []).map(({ house_members: _members, ...house }) => house as House);
  }

  /** Una casa di cui faccio parte (null se non esiste o non è mia) */
  async get(houseId: string): Promise<House | null> {
    const { data, error } = await this.supabase
      .from('houses')
      .select('*')
      .eq('id', houseId)
      .maybeSingle<House>();
    if (error) throw error;
    return data;
  }

  /**
   * Salva le modifiche alla casa. Le foto arrivano nell'ordine finale:
   * quelle nuove vengono caricate, quelle tolte vengono cancellate dallo Storage.
   */
  async update(houseId: string, input: NewHouse & { isActive: boolean }, photos: PhotoItem[]): Promise<House> {
    const before = await this.get(houseId);
    if (!before) throw new Error('Casa non trovata');

    const urls = await Promise.all(
      photos.map((p) => (p.kind === 'existing' ? Promise.resolve(p.url) : this.uploadPhoto(houseId, p.file))),
    );

    const { data, error } = await this.supabase
      .from('houses')
      .update({
        title: input.title,
        description: input.description,
        zone_id: input.zoneId,
        address_hint: input.addressHint,
        rent_monthly: input.rentMonthly,
        bills_included: input.billsIncluded,
        room_type: input.roomType,
        available_from: input.availableFrom,
        shared_dinners: input.sharedDinners,
        house_rules: input.rules,
        vote_rule: input.voteRule,
        photos: urls,
        is_active: input.isActive,
      })
      .eq('id', houseId)
      .select('*')
      .single<House>();
    if (error) throw error;

    // Foto tolte: le cancelliamo (se fallisce, pazienza: restano solo file orfani)
    const removed = before.photos
      .filter((url) => !urls.includes(url))
      .map((url) => url.split(`/${PHOTOS_BUCKET}/`)[1])
      .filter((path): path is string => !!path);
    if (removed.length > 0) await this.supabase.storage.from(PHOTOS_BUCKET).remove(removed);

    return data;
  }

  /** Cancella dallo Storage le foto indicate (per URL pubblico) */
  async removePhotos(urls: string[]): Promise<void> {
    const paths = urls.map((url) => url.split(`/${PHOTOS_BUCKET}/`)[1]).filter((path): path is string => !!path);
    if (paths.length > 0) await this.supabase.storage.from(PHOTOS_BUCKET).remove(paths);
  }

  /** I coinquilini di una casa, in ordine di arrivo */
  async members(houseId: string): Promise<HouseMember[]> {
    const { data, error } = await this.supabase
      .from('house_members')
      .select('is_admin, joined_at, profiles(id, display_name, avatar_url)')
      .eq('house_id', houseId)
      .order('joined_at')
      .returns<{ is_admin: boolean; profiles: Omit<HouseMember, 'is_admin'> | null }[]>();
    if (error) throw error;
    return (data ?? []).flatMap((row) => (row.profiles ? [{ ...row.profiles, is_admin: row.is_admin }] : []));
  }

  /**
   * Elimina la casa (solo chi l'ha creata). Con lei spariscono coinquilini,
   * swipe, match, chat e inviti: lo fa il database da solo (on delete cascade).
   * Le foto invece stanno nello Storage e le cancelliamo noi, prima.
   */
  async delete(houseId: string): Promise<void> {
    const user = this.auth.user();
    if (!user) throw new Error('Utente non autenticato');

    // Prima controlliamo di poterla eliminare: le foto non si toccano se poi il database dice no
    const { data: me, error: meError } = await this.supabase
      .from('house_members')
      .select('is_admin')
      .eq('house_id', houseId)
      .eq('profile_id', user.id)
      .maybeSingle<{ is_admin: boolean }>();
    if (meError) throw meError;
    if (!me?.is_admin) throw new Error('not_allowed');

    const house = await this.get(houseId);
    const paths = (house?.photos ?? [])
      .map((url) => url.split(`/${PHOTOS_BUCKET}/`)[1])
      .filter((path): path is string => !!path);
    if (paths.length > 0) await this.supabase.storage.from(PHOTOS_BUCKET).remove(paths);

    const { data, error } = await this.supabase.from('houses').delete().eq('id', houseId).select('id');
    if (error) throw error;
    // Se le regole di sicurezza bloccano l'eliminazione, non arriva un errore ma zero righe
    if (!data?.length) throw new Error('not_allowed');
  }

  /** Esco dalla casa (la casa resta agli altri coinquilini) */
  async leave(houseId: string): Promise<void> {
    const user = this.auth.user();
    if (!user) throw new Error('Utente non autenticato');
    const { data, error } = await this.supabase
      .from('house_members')
      .delete()
      .eq('house_id', houseId)
      .eq('profile_id', user.id)
      .select('house_id');
    if (error) throw error;
    if (!data?.length) throw new Error('not_allowed');
  }

  /**
   * Crea la casa e poi carica le foto.
   * L'ordine conta: le regole dello Storage permettono di caricare foto
   * solo ai coinquilini, e lo diventi appena la casa esiste.
   */
  async create(input: NewHouse, photos: File[]): Promise<House> {
    const user = this.auth.user();
    if (!user) throw new Error('Utente non autenticato');

    const { data: house, error } = await this.supabase
      .from('houses')
      .insert({
        created_by: user.id,
        title: input.title,
        description: input.description,
        zone_id: input.zoneId,
        address_hint: input.addressHint,
        rent_monthly: input.rentMonthly,
        bills_included: input.billsIncluded,
        room_type: input.roomType,
        available_from: input.availableFrom,
        shared_dinners: input.sharedDinners,
        house_rules: input.rules,
        vote_rule: input.voteRule,
      })
      .select('*')
      .single<House>();
    if (error) throw error;

    if (photos.length === 0) return house;

    const urls = await Promise.all(photos.map((photo) => this.uploadPhoto(house.id, photo)));

    const { data: updated, error: updateError } = await this.supabase
      .from('houses')
      .update({ photos: urls })
      .eq('id', house.id)
      .select('*')
      .single<House>();
    if (updateError) throw updateError;

    return updated;
  }

  private async uploadPhoto(houseId: string, file: File): Promise<string> {
    const image = await resizeImage(file, 1600, 0.82);
    const path = `${houseId}/${crypto.randomUUID()}.jpg`;

    const { error } = await this.supabase.storage
      .from(PHOTOS_BUCKET)
      .upload(path, image, { contentType: 'image/jpeg', upsert: false });
    if (error) throw error;

    return this.supabase.storage.from(PHOTOS_BUCKET).getPublicUrl(path).data.publicUrl;
  }
}
