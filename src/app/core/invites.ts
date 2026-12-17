import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { SupabaseService } from './supabase';

export interface InvitePreview {
  house_id: string;
  title: string;
  photo: string | null;
  rent_monthly: number;
  zone_name: string | null;
  members: string[];
  already_member: boolean;
}

const PENDING_KEY = 'rm_pending_invite';

@Injectable({ providedIn: 'root' })
export class InviteService {
  private supabase = inject(SupabaseService).client;

  /** Crea (o riusa) il codice d'invito di una casa */
  async create(houseId: string): Promise<string> {
    const { data, error } = await this.supabase.rpc('create_house_invite', { p_house: houseId });
    if (error) throw error;
    return data as string;
  }

  /**
   * Il link da condividere, es. https://roommater-hazel.vercel.app/invito/K7MQ2XRP
   * Usa sempre l'indirizzo pubblico (environment.appUrl), anche se l'app è
   * aperta da un'anteprima di Vercel protetta da login.
   */
  link(code: string): string {
    return `${environment.appUrl}/invito/${code}`;
  }

  /** Anteprima della casa (null se l'invito non esiste o è scaduto) */
  async preview(code: string): Promise<InvitePreview | null> {
    const { data, error } = await this.supabase.rpc('get_invite_preview', { p_code: code });
    if (error) throw error;
    const rows = (data ?? []) as InvitePreview[];
    return rows[0] ?? null;
  }

  /** Entra nella casa: restituisce l'id della casa */
  async accept(code: string): Promise<string> {
    const { data, error } = await this.supabase.rpc('accept_house_invite', { p_code: code });
    if (error) throw error;
    return data as string;
  }

  // ---------- Invito "in sospeso" ----------
  // Chi apre il link senza account deve prima registrarsi e fare l'onboarding:
  // teniamo da parte il codice per riprendere da dove eravamo.

  get pending(): string | null {
    try {
      return localStorage.getItem(PENDING_KEY);
    } catch {
      return null;
    }
  }

  set pending(code: string | null) {
    try {
      if (code) localStorage.setItem(PENDING_KEY, code);
      else localStorage.removeItem(PENDING_KEY);
    } catch {
      // localStorage non disponibile (es. navigazione privata molto restrittiva)
    }
  }
}
