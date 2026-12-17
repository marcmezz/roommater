import { Component, computed, inject, OnInit, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { Habits, ProfileService, UserRole, Zone } from '../../core/profile';

type StepId = 'role' | 'about' | 'lifestyle' | 'search';

const INTEREST_OPTIONS = [
  'Cucina', 'Sport', 'Serie TV', 'Musica', 'Viaggi', 'Lettura', 'Videogiochi', 'Cinema',
  'Arte', 'Escursioni', 'Palestra', 'Feste', 'Giochi da tavolo', 'Fotografia', 'Yoga', 'Tennis',
];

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
  imports: [ReactiveFormsModule],
  templateUrl: './onboarding.html',
  styleUrl: './onboarding.scss',
})
export class Onboarding implements OnInit {
  private profiles = inject(ProfileService);
  private router = inject(Router);
  private fb = inject(NonNullableFormBuilder);

  readonly interestOptions = INTEREST_OPTIONS;
  readonly maxInterests = 8;

  readonly puliziaOptions = [
    { value: 1, label: 'Zen' },
    { value: 2, label: 'Easy' },
    { value: 3, label: 'Medio' },
    { value: 4, label: 'Preciso' },
    { value: 5, label: 'Maniaco' },
  ] as const;
  readonly orariOptions = [
    { value: 'mattiniero', label: 'Mattiniero' },
    { value: 'flessibile', label: 'Flessibile' },
    { value: 'notturno', label: 'Nottambulo' },
  ] as const;
  readonly ospitiOptions = [
    { value: 'raramente', label: 'Raramente' },
    { value: 'a volte', label: 'A volte' },
    { value: 'spesso', label: 'Spesso' },
  ] as const;
  readonly yesNoOptions = [
    { value: false, label: 'No' },
    { value: true, label: 'Sì' },
  ] as const;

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
  readonly customInterest = signal('');
  readonly habits = signal<Habits>({
    pulizia: 3,
    orari: 'flessibile',
    fumo: false,
    animali: false,
    ospiti: 'a volte',
  });
  readonly customInterests = computed(() =>
    this.interests().filter((i) => !INTEREST_OPTIONS.includes(i)),
  );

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
    try {
      this.zones.set(await this.profiles.getZones());
    } catch {
      this.error.set('Non riesco a caricare i quartieri. Ricarica la pagina.');
    }
  }

  chooseRole(role: UserRole) {
    this.role.set(role);
  }

  isInterestSelected(interest: string): boolean {
    return this.interests().includes(interest);
  }

  toggleInterest(interest: string) {
    this.interests.update((list) => {
      if (list.includes(interest)) return list.filter((i) => i !== interest);
      return list.length < this.maxInterests ? [...list, interest] : list;
    });
  }

  addCustomInterest() {
    const value = this.customInterest().trim();
    if (!value) return;
    const formatted = value.charAt(0).toUpperCase() + value.slice(1);
    const exists = this.interests().some((i) => i.toLowerCase() === formatted.toLowerCase());
    if (!exists && this.interests().length < this.maxInterests) {
      this.interests.update((list) => [...list, formatted]);
    }
    this.customInterest.set('');
  }

  setHabit<K extends keyof Habits>(key: K, value: Habits[K]) {
    this.habits.update((h) => ({ ...h, [key]: value }));
  }

  isZoneSelected(id: number): boolean {
    return this.selectedZones().includes(id);
  }

  toggleZone(id: number) {
    this.selectedZones.update((list) =>
      list.includes(id) ? list.filter((z) => z !== id) : [...list, id],
    );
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
      await this.router.navigateByUrl('/');
    } catch {
      this.error.set('Non sono riuscito a salvare il profilo. Riprova tra un attimo.');
    } finally {
      this.saving.set(false);
    }
  }
}
