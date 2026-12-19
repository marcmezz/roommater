import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { House, HouseRules, HouseService, NewHouse, PhotoItem, RoomType, SharedDinners, VOTE_RULES, VoteRule, votesNeeded } from '../../core/house';
import { AuthService } from '../../core/auth';
import { ProfileService, Zone } from '../../core/profile';

/** Una foto nel modulo, con l'anteprima da mostrare */
interface PhotoDraft {
  item: PhotoItem;
  preview: string;
}

const MAX_PHOTOS = 6;
const MAX_FILE_MB = 15;

@Component({
  selector: 'app-create-house',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './create-house.html',
  styleUrl: './create-house.scss',
})
export class CreateHouse implements OnInit, OnDestroy {
  private houses = inject(HouseService);
  private profiles = inject(ProfileService);
  private router = inject(Router);
  private fb = inject(NonNullableFormBuilder);
  private auth = inject(AuthService);

  /** Presente su /casa/:id/modifica, assente su /casa/nuova */
  readonly houseId = inject(ActivatedRoute).snapshot.paramMap.get('id');
  readonly isEdit = !!this.houseId;

  readonly maxPhotos = MAX_PHOTOS;

  readonly roomTypeOptions: readonly { value: RoomType; label: string }[] = [
    { value: 'singola', label: 'Singola' },
    { value: 'doppia', label: 'Doppia' },
  ];
  readonly dinnerOptions: readonly { value: SharedDinners; label: string }[] = [
    { value: 'spesso', label: 'Spesso' },
    { value: 'a volte', label: 'A volte' },
    { value: 'mai', label: 'Ognuno per sé' },
  ];
  readonly ospitiOptions: readonly { value: HouseRules['ospiti']; label: string }[] = [
    { value: 'raramente', label: 'Raramente' },
    { value: 'a volte', label: 'A volte' },
    { value: 'spesso', label: 'Benvenuti!' },
  ];
  readonly yesNoOptions: readonly { value: boolean; label: string }[] = [
    { value: false, label: 'No' },
    { value: true, label: 'Sì' },
  ];

  readonly zones = signal<Zone[]>([]);
  readonly photos = signal<PhotoDraft[]>([]);
  readonly photoError = signal<string | null>(null);

  readonly roomType = signal<RoomType>('singola');
  readonly sharedDinners = signal<SharedDinners>('a volte');

  // ---------- Il voto della casa ----------
  readonly voteRules = VOTE_RULES;
  // Le case nuove partono a maggioranza: con un solo iscritto è come "basta uno"
  readonly voteRule = signal<VoteRule>('majority');
  readonly voteHint = computed(() => {
    const rule = this.voteRule();
    const hint = VOTE_RULES.find((r) => r.value === rule)!.hint;
    const members = this.otherMembers() + 1;
    if (members <= 1 || rule === 'any') return hint;
    return `${hint} Oggi siete in ${members} nell'app: servono ${votesNeeded(rule, members)} sì.`;
  });
  readonly billsIncluded = signal(false);
  /** Annuncio visibile ai cercatori (false = in pausa) */
  readonly isActive = signal(true);
  readonly loading = signal(false);
  readonly rules = signal<HouseRules>({ fumo: false, animali: false, ospiti: 'a volte' });

  readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(80)]],
    description: ['', Validators.maxLength(1000)],
    zoneId: [0, [Validators.required, Validators.min(1)]],
    addressHint: ['', Validators.maxLength(80)],
    rentMonthly: [400, [Validators.required, Validators.min(50), Validators.max(3000)]],
    availableFrom: [''],
  });

  /** Ho creato io la casa? (solo così posso eliminarla) */
  readonly isAdmin = signal(false);
  readonly otherMembers = signal(0);
  /** Finestra di conferma aperta: elimina o esci */
  readonly confirming = signal<'delete' | 'leave' | null>(null);
  /** ", anche per gli altri 2 coinquilini" (vuoto se sei da solo) */
  readonly othersNote = computed(() => {
    const n = this.otherMembers();
    if (n === 0) return '';
    return n === 1 ? ", anche per l'altro coinquilino" : `, anche per gli altri ${n} coinquilini`;
  });
  readonly removing = signal(false);

  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  async ngOnInit() {
    this.loading.set(this.isEdit);
    try {
      const [zones, house, members] = await Promise.all([
        this.profiles.getZones(),
        this.houseId ? this.houses.get(this.houseId) : Promise.resolve(null),
        this.houseId ? this.houses.members(this.houseId) : Promise.resolve([]),
      ]);
      const me = this.auth.user()?.id;
      this.isAdmin.set(members.some((m) => m.id === me && m.is_admin));
      this.otherMembers.set(members.filter((m) => m.id !== me).length);
      this.zones.set(zones);
      if (this.isEdit) {
        if (!house) {
          this.error.set('Questa casa non esiste o non fai parte dei suoi coinquilini.');
          return;
        }
        this.fill(house);
      }
    } catch {
      this.error.set('Non riesco a caricare i dati. Ricarica la pagina.');
    } finally {
      this.loading.set(false);
    }
  }

  ngOnDestroy() {
    this.photos().forEach((p) => p.item.kind === 'new' && URL.revokeObjectURL(p.preview));
  }

  /** Riempie il modulo con i dati della casa da modificare */
  private fill(house: House) {
    this.form.setValue({
      title: house.title,
      description: house.description ?? '',
      zoneId: house.zone_id ?? 0,
      addressHint: house.address_hint ?? '',
      rentMonthly: house.rent_monthly,
      availableFrom: house.available_from ?? '',
    });
    this.roomType.set(house.room_type);
    this.sharedDinners.set(house.shared_dinners ?? 'a volte');
    this.voteRule.set(house.vote_rule ?? 'any');
    this.billsIncluded.set(house.bills_included);
    this.rules.update((r) => ({ ...r, ...house.house_rules }));
    this.isActive.set(house.is_active);
    this.photos.set(house.photos.map((url) => ({ item: { kind: 'existing', url }, preview: url })));
  }

  onPhotosSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = ''; // permette di riselezionare lo stesso file
    this.photoError.set(null);

    const room = MAX_PHOTOS - this.photos().length;
    const valid = files.filter((f) => f.type.startsWith('image/') && f.size <= MAX_FILE_MB * 1024 * 1024);

    if (valid.length < files.length) {
      this.photoError.set(`Solo immagini, massimo ${MAX_FILE_MB} MB l'una.`);
    }
    if (valid.length > room) {
      this.photoError.set(`Puoi caricare al massimo ${MAX_PHOTOS} foto.`);
    }

    const drafts: PhotoDraft[] = valid
      .slice(0, room)
      .map((file) => ({ item: { kind: 'new', file }, preview: URL.createObjectURL(file) }));
    this.photos.update((list) => [...list, ...drafts]);
  }

  removePhoto(index: number) {
    this.photos.update((list) => {
      if (list[index].item.kind === 'new') URL.revokeObjectURL(list[index].preview);
      return list.filter((_, i) => i !== index);
    });
  }

  /** Sposta una foto in prima posizione: sarà la copertina della card */
  makeCover(index: number) {
    this.photos.update((list) => [list[index], ...list.filter((_, i) => i !== index)]);
  }

  setRule<K extends keyof HouseRules>(key: K, value: HouseRules[K]) {
    this.rules.update((r) => ({ ...r, [key]: value }));
  }

  async submit() {
    if (this.form.invalid || this.photos().length === 0) {
      this.form.markAllAsTouched();
      if (this.photos().length === 0) this.photoError.set('Aggiungi almeno una foto della stanza.');
      return;
    }

    this.saving.set(true);
    this.error.set(null);
    const value = this.form.getRawValue();

    const input: NewHouse = {
      title: value.title.trim(),
      description: value.description.trim() || null,
      zoneId: value.zoneId,
      addressHint: value.addressHint.trim() || null,
      rentMonthly: value.rentMonthly,
      billsIncluded: this.billsIncluded(),
      roomType: this.roomType(),
      availableFrom: value.availableFrom || null,
      sharedDinners: this.sharedDinners(),
      rules: this.rules(),
      voteRule: this.voteRule(),
    };

    try {
      if (this.houseId) {
        await this.houses.update(this.houseId, { ...input, isActive: this.isActive() }, this.photos().map((p) => p.item));
        await this.router.navigateByUrl('/profilo');
        return;
      }
      await this.houses.create(
        input,
        this.photos().flatMap((p) => (p.item.kind === 'new' ? [p.item.file] : [])),
      );
      await this.router.navigateByUrl('/');
    } catch {
      this.error.set('Non sono riuscito a salvare la casa. Riprova tra un attimo.');
    } finally {
      this.saving.set(false);
    }
  }

  /** Conferma nella finestra: elimina la casa (chi l'ha creata) o esci (gli altri) */
  async confirmRemove() {
    const action = this.confirming();
    if (!this.houseId || !action) return;

    this.removing.set(true);
    this.error.set(null);
    try {
      if (action === 'delete') await this.houses.delete(this.houseId);
      else await this.houses.leave(this.houseId);
      this.confirming.set(null);
      await this.router.navigateByUrl('/profilo');
    } catch {
      this.confirming.set(null);
      this.error.set(
        action === 'delete'
          ? 'Non sono riuscito a eliminare la casa. Solo chi l\'ha creata può farlo.'
          : 'Non sono riuscito a farti uscire dalla casa. Riprova.',
      );
    } finally {
      this.removing.set(false);
    }
  }
}
