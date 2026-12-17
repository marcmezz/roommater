import { Component, computed, inject, OnInit, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { InviteService } from '../../core/invites';
import { Habits, ProfileService, UserRole, Zone } from '../../core/profile';
import { HabitsPicker } from '../../shared/habits-picker';
import { InterestsPicker } from '../../shared/interests-picker';
import { ZonesPicker } from '../../shared/zones-picker';

type StepId = 'role' | 'about' | 'lifestyle' | 'search';

/** Roommater è solo per maggiorenni */
function adultValidator(control: AbstractControl<string>): ValidationErrors | null {
  if (!control.value) return null;
  const birth = new Date(control.value);
  if (Number.isNaN(birth.getTime())) return { date: true };
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const beforeBirthday =
    today.getMonth() < birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (beforeBirthday) age--;
  if (age < 18) return { underage: true };
  if (age > 100) return { date: true };
  return null;
}

@Component({
  selector: 'app-onboarding',
  imports: [ReactiveFormsModule, InterestsPicker, HabitsPicker, ZonesPicker],
  templateUrl: './onboarding.html',
  styleUrl: './onboarding.scss',
})
export class Onboarding implements OnInit {
  private profiles = inject(ProfileService);
  private router = inject(Router);
  private invites = inject(InviteService);

  /** Arriva da un link d'invito? Allora entrerà in una casa esistente */
  readonly invited = !!this.invites.pending;
  private fb = inject(NonNullableFormBuilder);

  readonly maxInterests = 8;

  // ---------- Navigazione tra i passi ----------
  readonly role = signal<UserRole | null>(null);
  readonly stepIndex = signal(0);
  readonly steps = computed<StepId[]>(() =>
    this.role() === 'offerer' ? ['role', 'about', 'lifestyle'] : ['role', 'about', 'lifestyle', 'search'],
  );
  readonly step = computed(() => this.steps()[this.stepIndex()]);
  readonly isLast = computed(() => this.stepIndex() === this.steps().length - 1);
  readonly progress = computed(() => Math.round(((this.stepIndex() + 1) / this.steps().length) * 100));

  // ---------- Passo 2: su di te ----------
  readonly about = this.fb.group({
    displayName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(40)]],
    birthDate: ['', [Validators.required, adultValidator]],
    occupation: ['', Validators.maxLength(60)],
    bio: ['', Validators.maxLength(500)],
  });

  // ---------- Passo 3: interessi e abitudini ----------
  readonly interests = signal<string[]>([]);
  readonly habits = signal<Habits>({
    pulizia: 3,
    orari: 'flessibile',
    fumo: false,
    animali: false,
    ospiti: 'a volte',
  });

  // ---------- Passo 4: dove e quanto (solo cercatori) ----------
  readonly zones = signal<Zone[]>([]);
  readonly selectedZones = signal<number[]>([]);
  readonly search = this.fb.group({
    budgetMax: [450, [Validators.required, Validators.min(100), Validators.max(3000)]],
    moveInFrom: [''],
  });

  // ---------- Stato del salvataggio ----------
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  async ngOnInit() {
    if (this.invited) this.role.set('offerer');
    try {
      this.zones.set(await this.profiles.getZones());
    } catch {
      this.error.set('Non riesco a caricare i quartieri. Ricarica la pagina.');
    }
  }

  chooseRole(role: UserRole) {
    this.role.set(role);
  }

  canContinue(): boolean {
    switch (this.step()) {
      case 'role':
        return this.role() !== null;
      case 'about':
        return this.about.valid;
      case 'lifestyle':
        return this.interests().length > 0;
      case 'search':
        return this.search.valid;
    }
  }

  next() {
    if (!this.canContinue()) {
      this.about.markAllAsTouched();
      this.search.markAllAsTouched();
      return;
    }
    if (this.isLast()) {
      this.finish();
    } else {
      this.stepIndex.update((i) => i + 1);
    }
  }

  back() {
    this.stepIndex.update((i) => Math.max(0, i - 1));
  }

  private async finish() {
    const role = this.role();
    if (!role) return;

    this.saving.set(true);
    this.error.set(null);

    const about = this.about.getRawValue();
    const search = this.search.getRawValue();
    const isSeeker = role === 'seeker';

    try {
      await this.profiles.completeOnboarding({
        role,
        displayName: about.displayName.trim(),
        birthDate: about.birthDate || null,
        occupation: about.occupation.trim() || null,
        bio: about.bio.trim() || null,
        interests: this.interests(),
        habits: this.habits(),
        budgetMax: isSeeker ? search.budgetMax : null,
        moveInFrom: isSeeker ? search.moveInFrom || null : null,
        zoneIds: isSeeker ? this.selectedZones() : [],
      });
      const pending = this.invites.pending;
      await this.router.navigateByUrl(pending ? `/invito/${pending}` : '/');
    } catch {
      this.error.set('Non sono riuscito a salvare il profilo. Riprova tra un attimo.');
    } finally {
      this.saving.set(false);
    }
  }
}
