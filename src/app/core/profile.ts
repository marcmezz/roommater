import { inject, Injectable, signal } from '@angular/core';
import { AuthService } from './auth';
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

    // Zone di ricerca: le sostituiamo in blocco
    const { error: deleteError } = await this.supabase
      .from('seeker_zones')
      .delete()
      .eq('profile_id', user.id);
    if (deleteError) throw deleteError;

    if (isSeeker && input.zoneIds.length > 0) {
      const { error: zonesError } = await this.supabase
        .from('seeker_zones')
        .insert(input.zoneIds.map((zoneId) => ({ profile_id: user.id, zone_id: zoneId })));
      if (zonesError) throw zonesError;
    }

    this.profile.set(data);
    this.loadedFor = user.id;
  }
}
