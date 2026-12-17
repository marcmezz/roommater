import { inject, Injectable } from '@angular/core';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';

export type RoomType = 'singola' | 'doppia';
export type SharedDinners = 'spesso' | 'a volte' | 'mai';

export interface HouseRules {
  fumo: boolean;
  animali: boolean;
  ospiti: 'raramente' | 'a volte' | 'spesso';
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

/**
 * Rimpicciolisce una foto prima del caricamento: le foto dei telefoni pesano
 * 5-10 MB, così diventano circa 300 KB senza differenze visibili nelle card.
 */
export async function resizeImage(file: File, maxSide: number, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas non disponibile');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Conversione immagine fallita'))),
      'image/jpeg',
      quality,
    ),
  );
}
