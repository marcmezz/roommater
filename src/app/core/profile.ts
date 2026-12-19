import { inject, Injectable, signal } from '@angular/core';
import { AuthService } from './auth';
import { resizeImage } from './images';
import { SupabaseService } from './supabase';

export type UserRole = 'seeker' | 'offerer';

export interface Habits {
  /** Quanto tieni all'ordine, da 1 (rilassato) a 5 (maniacale) */
  pulizia: number;
  orari: 'mattiniero' | 'flessibile' | 'notturno';
  fumo: boolean;
  animali: boolean;
  ospiti: 'raramente' | 'a volte' | 'spesso';
}

export interface Profile {
  id: string;
  role: UserRole;
  display_name: string;
  birth_date: string | null;
  gender: string | null;
  occupation: string | null;
  bio: string | null;
  interests: string[];
  habits: Partial<Habits>;
  avatar_url: string | null;
  photos: string[];
  budget_max: number | null;
  move_in_from: string | null;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Zone {
  id: number;
  name: string;
}

/** Tutto quello che raccoglie l'onboarding */
export interface OnboardingData {
  role: UserRole;
  displayName: string;
  birthDate: string | null;
  occupation: string | null;
  bio: string | null;
  interests: string[];
  habits: Habits;
  budgetMax: number | null;
  moveInFrom: string | null;
  zoneIds: number[];
}

/** I campi modificabili dalla pagina Profilo */
export interface ProfileUpdate {
  displayName: string;
  birthDate: string | null;
  occupation: string | null;
  bio: string | null;
  interests: string[];
  habits: Habits;
  budgetMax: number | null;
  moveInFrom: string | null;
  zoneIds: number[];
}

const AVATARS_BUCKET = 'avatars';

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private supabase = inject(SupabaseService).client;
  private auth = inject(AuthService);

  /** Il profilo dell'utente loggato (null se non esiste ancora) */
  readonly profile = signal<Profile | null>(null);
  private loadedFor: string | null = null;

  /** Carica il profilo dell'utente loggato (una volta sola per utente) */
  async load(): Promise<Profile | null> {
    await this.auth.ready;
    const user = this.auth.user();
    if (!user) {
      this.profile.set(null);
      this.loadedFor = null;
      return null;
    }
    if (this.loadedFor === user.id) return this.profile();

    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle<Profile>();
    if (error) throw error;

    this.profile.set(data);
    this.loadedFor = user.id;
    return data;
  }

  /** Ricarica il profilo dal database (es. dopo essere entrati in una casa) */
  async refresh(): Promise<Profile | null> {
    this.loadedFor = null;
    return this.load();
  }

  async getZones(): Promise<Zone[]> {
    const { data, error } = await this.supabase
      .from('zones')
      .select('id, name')
      .order('name')
      .returns<Zone[]>();
    if (error) throw error;
    return data ?? [];
  }

  /** Salva il profilo a fine onboarding (crea o aggiorna) e le zone di ricerca */
  async completeOnboarding(input: OnboardingData): Promise<void> {
    const user = this.auth.user();
    if (!user) throw new Error('Utente non autenticato');

    const isSeeker = input.role === 'seeker';

    const { data, error } = await this.supabase
      .from('profiles')
      .upsert({
        id: user.id,
        role: input.role,
        display_name: input.displayName,
        birth_date: input.birthDate,
        occupation: input.occupation,
        bio: input.bio,
        interests: input.interests,
        habits: input.habits,
        budget_max: isSeeker ? input.budgetMax : null,
        move_in_from: isSeeker ? input.moveInFrom : null,
        onboarding_completed: true,
      })
      .select('*')
      .single<Profile>();
    if (error) throw error;

    await this.saveZones(user.id, isSeeker ? input.zoneIds : []);

    this.profile.set(data);
    this.loadedFor = user.id;
  }

  /** I quartieri in cui cerca l'utente loggato */
  async myZoneIds(): Promise<number[]> {
    const user = this.auth.user();
    if (!user) return [];
    const { data, error } = await this.supabase
      .from('seeker_zones')
      .select('zone_id')
      .eq('profile_id', user.id);
    if (error) throw error;
    return (data ?? []).map((row: { zone_id: number }) => row.zone_id);
  }

  /** Salva le modifiche fatte dalla pagina Profilo */
  async update(input: ProfileUpdate): Promise<void> {
    const user = this.auth.user();
    const current = this.profile();
    if (!user || !current) throw new Error('Utente non autenticato');

    const isSeeker = current.role === 'seeker';
    const { data, error } = await this.supabase
      .from('profiles')
      .update({
        display_name: input.displayName,
        birth_date: input.birthDate,
        occupation: input.occupation,
        bio: input.bio,
        interests: input.interests,
        habits: input.habits,
        budget_max: isSeeker ? input.budgetMax : null,
        move_in_from: isSeeker ? input.moveInFrom : null,
      })
      .eq('id', user.id)
      .select('*')
      .single<Profile>();
    if (error) throw error;

    if (isSeeker) await this.saveZones(user.id, input.zoneIds);
    this.profile.set(data);
  }

  /**
   * Carica una nuova foto profilo (rimpicciolita) e cancella la vecchia.
   * Il percorso avatars/<id utente>/... è l'unico permesso dalle regole dello Storage.
   */
  /** Cancella la foto profilo dallo Storage (prima di eliminare l'account) */
  async removeAvatarFile(): Promise<void> {
    const path = this.profile()?.avatar_url?.split(`/${AVATARS_BUCKET}/`)[1];
    if (path) await this.supabase.storage.from(AVATARS_BUCKET).remove([path]);
  }

  async uploadAvatar(file: File): Promise<void> {
    const user = this.auth.user();
    const current = this.profile();
    if (!user || !current) throw new Error('Utente non autenticato');

    const image = await resizeImage(file, 800, 0.85);
    const path = `${user.id}/${crypto.randomUUID()}.jpg`;

    const { error: uploadError } = await this.supabase.storage
      .from(AVATARS_BUCKET)
      .upload(path, image, { contentType: 'image/jpeg', upsert: false });
    if (uploadError) throw uploadError;

    const url = this.supabase.storage.from(AVATARS_BUCKET).getPublicUrl(path).data.publicUrl;

    const { data, error } = await this.supabase
      .from('profiles')
      .update({ avatar_url: url })
      .eq('id', user.id)
      .select('*')
      .single<Profile>();
    if (error) throw error;

    // La vecchia foto non serve più: se la cancellazione fallisce, pazienza
    const oldPath = current.avatar_url?.split(`/${AVATARS_BUCKET}/`)[1];
    if (oldPath) await this.supabase.storage.from(AVATARS_BUCKET).remove([oldPath]);

    this.profile.set(data);
  }

  /** Sostituisce in blocco le zone di ricerca */
  private async saveZones(userId: string, zoneIds: number[]): Promise<void> {
    const { error: deleteError } = await this.supabase
      .from('seeker_zones')
      .delete()
      .eq('profile_id', userId);
    if (deleteError) throw deleteError;

    if (zoneIds.length === 0) return;
    const { error } = await this.supabase
      .from('seeker_zones')
      .insert(zoneIds.map((zoneId) => ({ profile_id: userId, zone_id: zoneId })));
    if (error) throw error;
  }
}
