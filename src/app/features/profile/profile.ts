import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { AppShell } from '../../core/app-shell';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth';
import { House, HouseMember, HouseService } from '../../core/house';
import { InviteService } from '../../core/invites';
import { Habits, ProfileService, Zone } from '../../core/profile';
import { PushService } from '../../core/push';
import { SafetyService } from '../../core/safety';
import { errorCode } from '../../core/errors';
import { adultValidator } from '../../shared/validators';
import { InstallService } from '../../core/install';
import { Avatar } from '../../shared/avatar';
import { BottomNav } from '../../shared/bottom-nav';
import { HabitsPicker } from '../../shared/habits-picker';
import { InterestsPicker } from '../../shared/interests-picker';
import { ZonesPicker } from '../../shared/zones-picker';

const MAX_AVATAR_MB = 15;

@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, RouterLink, Avatar, BottomNav, InterestsPicker, HabitsPicker, ZonesPicker],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class ProfilePage implements OnInit, OnDestroy {
  private shell = inject(AppShell);

  readonly profiles = inject(ProfileService);
  private houses = inject(HouseService);
  private invites = inject(InviteService);
  private auth = inject(AuthService);
  readonly push = inject(PushService);
  readonly install = inject(InstallService);
  readonly pushBusy = signal(false);
  /** Errore delle notifiche, mostrato proprio sotto il pulsante */
  readonly pushError = signal<string | null>(null);
  private router = inject(Router);
  private fb = inject(NonNullableFormBuilder);

  readonly isSeeker = computed(() => this.profiles.profile()?.role === 'seeker');
  readonly email = computed(() => this.auth.user()?.email ?? '');

  readonly form = this.fb.group({
    displayName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(40)]],
    birthDate: ['', adultValidator],
    occupation: ['', Validators.maxLength(60)],
    bio: ['', Validators.maxLength(500)],
    budgetMax: [450, [Validators.min(100), Validators.max(3000)]],
    moveInFrom: [''],
  });

  readonly interests = signal<string[]>([]);
  readonly habits = signal<Habits>({ pulizia: 3, orari: 'flessibile', fumo: false, animali: false, ospiti: 'a volte' });
  readonly zones = signal<Zone[]>([]);
  readonly selectedZones = signal<number[]>([]);
  readonly myHouses = signal<House[]>([]);
  /** Coinquilini di ogni casa, per id casa */
  readonly members = signal<Record<string, HouseMember[]>>({});
  /** Link d'invito generato, per id casa */
  readonly inviteLinks = signal<Record<string, string>>({});
  readonly inviteBusy = signal(false);
  readonly copied = signal(false);
  readonly canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly uploading = signal(false);
  readonly saved = signal(false);
  readonly error = signal<string | null>(null);

  async ngOnInit() {
    this.shell.enter();
    const me = this.profiles.profile();
    if (!me) return;

    this.form.setValue({
      displayName: me.display_name,
      birthDate: me.birth_date ?? '',
      occupation: me.occupation ?? '',
      bio: me.bio ?? '',
      budgetMax: me.budget_max ?? 450,
      moveInFrom: me.move_in_from ?? '',
    });
    this.interests.set(me.interests);
    this.habits.update((h) => ({ ...h, ...me.habits }));

    try {
      if (me.role === 'seeker') {
        const [zones, mine] = await Promise.all([this.profiles.getZones(), this.profiles.myZoneIds()]);
        this.zones.set(zones);
        this.selectedZones.set(mine);
      } else {
        const houses = await this.houses.myHouses();
        this.myHouses.set(houses);
        const lists = await Promise.all(houses.map((h) => this.houses.members(h.id)));
        this.members.set(Object.fromEntries(houses.map((h, i) => [h.id, lists[i]])));
      }
    } catch {
      this.error.set('Non riesco a caricare tutti i dati. Ricarica la pagina.');
    } finally {
      this.loading.set(false);
    }
  }

  async onAvatarSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/') || file.size > MAX_AVATAR_MB * 1024 * 1024) {
      this.error.set(`Scegli un'immagine di massimo ${MAX_AVATAR_MB} MB.`);
      return;
    }

    this.uploading.set(true);
    this.error.set(null);
    try {
      await this.profiles.uploadAvatar(file);
    } catch {
      this.error.set('Non sono riuscito a caricare la foto. Riprova.');
    } finally {
      this.uploading.set(false);
    }
  }

  async save() {
    if (this.form.invalid || this.interests().length === 0) {
      this.form.markAllAsTouched();
      this.error.set(this.interests().length === 0 ? 'Scegli almeno un interesse.' : 'Controlla i campi evidenziati.');
      return;
    }

    this.saving.set(true);
    this.saved.set(false);
    this.error.set(null);
    const v = this.form.getRawValue();

    try {
      await this.profiles.update({
        displayName: v.displayName.trim(),
        birthDate: v.birthDate || null,
        occupation: v.occupation.trim() || null,
        bio: v.bio.trim() || null,
        interests: this.interests(),
        habits: this.habits(),
        budgetMax: v.budgetMax,
        moveInFrom: v.moveInFrom || null,
        zoneIds: this.selectedZones(),
      });
      this.saved.set(true);
      setTimeout(() => this.saved.set(false), 2500);
    } catch {
      this.error.set('Non sono riuscito a salvare. Riprova tra un attimo.');
    } finally {
      this.saving.set(false);
    }
  }

  /** Genera (o recupera) il link d'invito della casa */
  async createInvite(house: House) {
    this.inviteBusy.set(true);
    this.error.set(null);
    try {
      const code = await this.invites.create(house.id);
      this.inviteLinks.update((links) => ({ ...links, [house.id]: this.invites.link(code) }));
    } catch {
      this.error.set("Non sono riuscito a creare l'invito. Riprova.");
    } finally {
      this.inviteBusy.set(false);
    }
  }

  inviteMessage(house: House, link: string): string {
    return `Ciao! Sto cercando il nuovo coinquilino per "${house.title}" su Roommater: entra anche tu nella casa, così scegliamo insieme 👉 ${link}`;
  }

  whatsappUrl(house: House, link: string): string {
    return `https://wa.me/?text=${encodeURIComponent(this.inviteMessage(house, link))}`;
  }

  async share(house: House, link: string) {
    try {
      await navigator.share({ title: 'Roommater', text: this.inviteMessage(house, link), url: link });
    } catch {
      // condivisione annullata: niente da fare
    }
  }

  async copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.error.set('Non riesco a copiare: tieni premuto sul link per copiarlo a mano.');
    }
  }

  async togglePush() {
    this.pushBusy.set(true);
    this.pushError.set(null);
    try {
      if (this.push.status() === 'on') await this.push.disable();
      else await this.push.enable();
    } catch (err) {
      console.error('Notifiche push:', err);
      const detail = err instanceof Error ? err.message : ((err as { message?: string })?.message ?? String(err));
      this.pushError.set(
        this.push.status() === 'denied'
          ? 'Hai bloccato le notifiche: riattivale dalle impostazioni del browser.'
          : `Non sono riuscito ad attivare le notifiche: ${detail}`,
      );
    } finally {
      this.pushBusy.set(false);
    }
  }

  // ---------- Elimina account ----------
  private safety = inject(SafetyService);
  readonly deleting = signal(false);
  readonly deleteWord = signal('');
  readonly deletingBusy = signal(false);
  readonly deleteError = signal<string | null>(null);
  readonly deleteCode = signal<string | null>(null);

  cancelDelete() {
    this.deleting.set(false);
    this.deleteWord.set('');
    this.deleteError.set(null);
  }

  async deleteAccount() {
    if (this.deletingBusy()) return;
    this.deletingBusy.set(true);
    this.deleteError.set(null);
    this.deleteCode.set(null);
    try {
      await this.safety.deleteAccount();
      this.router.navigate(['/login'], { state: { notice: 'Account eliminato. Ci mancherai! 👋' } });
    } catch (e) {
      this.deleteCode.set(errorCode(e));
      this.deleteError.set('Non sono riuscito a eliminare l\'account. Riprova tra un attimo.');
      this.deletingBusy.set(false);
    }
  }

  async logout() {
    await this.push.forgetDevice().catch(() => undefined);
    await this.auth.signOut();
    this.router.navigateByUrl('/login');
  }

  ngOnDestroy() {
    this.shell.leave();
  }
}
