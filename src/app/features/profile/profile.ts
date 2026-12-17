import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth';
import { House, HouseService } from '../../core/house';
import { Habits, ProfileService, Zone } from '../../core/profile';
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
export class ProfilePage implements OnInit {
  readonly profiles = inject(ProfileService);
  private houses = inject(HouseService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private fb = inject(NonNullableFormBuilder);

  readonly isSeeker = computed(() => this.profiles.profile()?.role === 'seeker');
  readonly email = computed(() => this.auth.user()?.email ?? '');

  readonly form = this.fb.group({
    displayName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(40)]],
    birthDate: [''],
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

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly uploading = signal(false);
  readonly saved = signal(false);
  readonly error = signal<string | null>(null);

  async ngOnInit() {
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
        this.myHouses.set(await this.houses.myHouses());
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

  async logout() {
    await this.auth.signOut();
    this.router.navigateByUrl('/login');
  }
}
