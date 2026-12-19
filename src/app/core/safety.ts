import { inject, Injectable } from '@angular/core';
import { AuthService } from './auth';
import { HouseService } from './house';
import { InviteService } from './invites';
import { ProfileService } from './profile';
import { PushService } from './push';
import { SupabaseService } from './supabase';

export type ReportReason = 'fake' | 'offensive' | 'spam' | 'scam' | 'other';

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'offensive', label: 'Comportamento offensivo o molesto' },
  { value: 'fake', label: 'Profilo o annuncio falso' },
  { value: 'scam', label: 'Truffa o richiesta di soldi' },
  { value: 'spam', label: 'Spam o pubblicità' },
  { value: 'other', label: 'Altro' },
];

/** Blocchi, segnalazioni ed eliminazione dell'account */
@Injectable({ providedIn: 'root' })
export class SafetyService {
  private supabase = inject(SupabaseService).client;
  private auth = inject(AuthService);
  private houses = inject(HouseService);
  private profiles = inject(ProfileService);
  private push = inject(PushService);
  private invites = inject(InviteService);

  /**
   * Blocca la coppia casa/cercatore: la chat sparisce per tutti e non vi
   * rivedrete più. Con un motivo diventa anche una segnalazione.
   */
  async block(houseId: string, seekerId: string, reason: ReportReason | null = null, details = ''): Promise<void> {
    const { error } = await this.supabase.rpc('block_pair', {
      p_house: houseId,
      p_seeker: seekerId,
      p_reason: reason,
      p_details: details || null,
    });
    if (error) throw error;
  }

  /**
   * Elimina l'account. Prima le foto (dopo non avremmo più il permesso di
   * toccarle), poi l'utente: il database pensa al resto.
   */
  async deleteAccount(): Promise<void> {
    if (!this.auth.user()) throw new Error('Utente non autenticato');

    // Le case dove vivo da solo spariranno: via anche le loro foto
    for (const house of await this.houses.myHouses()) {
      const members = await this.houses.members(house.id);
      if (members.length <= 1) await this.houses.removePhotos(house.photos ?? []);
    }
    await this.profiles.removeAvatarFile();

    const { error } = await this.supabase.rpc('delete_my_account');
    if (error) throw error;

    await this.push.unsubscribeDevice();
    this.invites.pending = null;
    // La sessione è ormai di un utente che non esiste: la chiudiamo qui
    await this.supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
}
