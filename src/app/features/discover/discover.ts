import { NgTemplateOutlet } from '@angular/common';
import { AppShell } from '../../core/app-shell';
import { Component, computed, inject, OnDestroy, OnInit, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ageFrom, FeedCard, FeedService, HouseCard, SeekerCard, SwipeDirection } from '../../core/feed';
import { House, HouseService, votesNeeded } from '../../core/house';
import { InviteService } from '../../core/invites';
import { ProfileService } from '../../core/profile';
import { PushService } from '../../core/push';
import { errorCode } from '../../core/errors';
import { REPORT_REASONS, ReportReason, SafetyService } from '../../core/safety';
import { Avatar, avatarColor } from '../../shared/avatar';
import { BottomNav } from '../../shared/bottom-nav';
import { InstallBanner } from '../../shared/install-banner';
import { Swipeable } from './swipeable';

@Component({
  selector: 'app-discover',
  imports: [RouterLink, NgTemplateOutlet, Swipeable, BottomNav, Avatar, InstallBanner],
  templateUrl: './discover.html',
  styleUrl: './discover.scss',
})
export class Discover implements OnInit, OnDestroy {
  private shell = inject(AppShell);

  readonly profiles = inject(ProfileService);
  private feed = inject(FeedService);
  private houses = inject(HouseService);
  private invites = inject(InviteService);
  readonly push = inject(PushService);
  private router = inject(Router);

  private swipeable = viewChild(Swipeable);

  readonly isSeeker = computed(() => this.profiles.profile()?.role === 'seeker');
  readonly myHouse = signal<House | null>(null);
  /** Quanti coinquilini della mia casa sono nell'app (per il voto) */
  readonly houseMembers = signal(1);

  /** "Decidete a maggioranza: servono 2 sì su 3" */
  readonly voteLine = computed(() => {
    const house = this.myHouse();
    const members = this.houseMembers();
    if (!house || members <= 1) return null;
    const rule = house.vote_rule ?? 'any';
    if (rule === 'any') return `Basta il sì di uno di voi ${members}`;
    const needed = votesNeeded(rule, members);
    return rule === 'all' ? `Decidete tutti insieme: servono ${needed} sì su ${members}` : `Decidete a maggioranza: servono ${needed} sì su ${members}`;
  });

  /** "Giulia ha già bussato", "Giulia e Luca hanno già bussato" */
  votedText(names: string[]): string {
    if (names.length === 1) return `${names[0]} ha già bussato`;
    return `${names.slice(0, -1).join(', ')} e ${names.at(-1)} hanno già bussato`;
  }

  readonly cards = signal<FeedCard[]>([]);
  readonly current = computed(() => this.cards()[0] ?? null);
  readonly next = computed(() => this.cards()[1] ?? null);
  /** La card in cima, come lista: così cambiando card la direttiva riparte da zero */
  readonly top = computed(() => (this.current() ? [this.current()!] : []));

  readonly photoIndex = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly match = signal<{ id: string; names: string } | null>(null);

  readonly ageFrom = ageFrom;

  /** "2027-02-01" → "febbraio 2027" */
  monthYear(date: string): string {
    return new Date(date).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  }

  async ngOnInit() {
    this.shell.enter();
    // Un invito rimasto in sospeso (link aperto prima del login)? Riprendiamolo
    const pending = this.invites.pending;
    if (pending) {
      await this.router.navigate(['/invito', pending]);
      return;
    }
    await this.load();
  }

  async load() {
    const me = this.profiles.profile();
    if (!me) return;

    this.loading.set(true);
    this.error.set(null);
    try {
      if (me.role === 'seeker') {
        this.cards.set(await this.feed.seekerFeed(me));
      } else {
        const [house] = await this.houses.myHouses();
        this.myHouse.set(house ?? null);
        if (house) this.houseMembers.set(Math.max(1, (await this.houses.members(house.id)).length));
        this.cards.set(house ? await this.feed.houseFeed(house.id, me, house) : []);
      }
    } catch {
      this.error.set('Non riesco a caricare le card. Controlla la connessione e riprova.');
    } finally {
      this.loading.set(false);
    }
  }

  // ---------- Pannello info ----------
  readonly infoOpen = signal(false);
  private infoStartY = 0;

  openInfo() {
    this.infoOpen.set(true);
    // Il focus va al pannello, così Esc lo chiude e chi usa lo screen reader ci arriva
    setTimeout(() => (document.querySelector('.info') as HTMLElement | null)?.focus());
  }

  closeInfo() {
    this.infoOpen.set(false);
  }

  /** Trascinando il pannello verso il basso (dall'intestazione) si chiude */
  infoDown(event: PointerEvent) {
    this.infoStartY = (event.target as HTMLElement).closest('.info__head') ? event.clientY : NaN;
  }

  infoUp(event: PointerEvent) {
    if (event.clientY - this.infoStartY > 50) this.closeInfo();
  }

  /** "Giulia e Luca", "Giulia, Luca e Sara", "Giulia, Luca e altri 2" */
  mateNames(mates: { display_name: string }[]): string {
    const names = mates.map((m) => m.display_name);
    if (names.length <= 1) return names[0] ?? '';
    if (names.length <= 3) return `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
    return `${names.slice(0, 2).join(', ')} e altri ${names.length - 2}`;
  }

  /** Nella card: prima gli interessi in comune, poi gli altri (max 2) */
  topInterests(card: SeekerCard): string[] {
    const shared = card.seeker.interests.filter((i) => this.isShared(i, card.sharedInterests));
    const others = card.seeker.interests.filter((i) => !this.isShared(i, card.sharedInterests));
    return [...shared, ...others].slice(0, 2);
  }

  /** Pulsanti Passo / Busso!: animano la card, poi parte decide() */
  press(direction: SwipeDirection) {
    this.swipeable()?.fling(direction);
  }

  async decide(card: FeedCard, direction: SwipeDirection) {
    const me = this.profiles.profile();
    if (!me) return;

    // Togliamo subito la card: l'app resta reattiva mentre salviamo
    this.cards.update((list) => list.slice(1));
    this.photoIndex.set(0);
    this.infoOpen.set(false);

    try {
      const { matchId } =
        card.kind === 'house'
          ? await this.feed.swipe({ houseId: card.house.id, seekerId: me.id, actor: 'seeker', direction })
          : await this.feed.swipe({ houseId: this.myHouse()!.id, seekerId: card.seeker.id, actor: 'house', direction });

      if (!matchId && card.kind === 'seeker' && direction === 'like') {
        const house = this.myHouse();
        const members = this.houseMembers();
        const rule = house?.vote_rule ?? 'any';
        if (members > 1 && rule !== 'any') {
          const yes = card.votes.length + 1;
          const needed = votesNeeded(rule, members);
          this.showNotice(
            yes >= needed
              ? `La casa ha detto sì a ${card.seeker.display_name}! Se bussa anche a voi, è match.`
              : `Hai bussato a ${card.seeker.display_name}: ${yes} sì su ${needed}. Ora tocca agli altri!`,
          );
        }
      }

      if (matchId) {
        this.match.set({
          id: matchId,
          names:
            card.kind === 'house'
              ? card.housemates.map((h) => h.display_name).join(' e ') || 'la casa'
              : card.seeker.display_name,
        });
      }
    } catch {
      this.error.set('Ops, la tua scelta non è stata salvata. Riprova più tardi.');
    }

    if (this.cards().length === 0) await this.load();
  }

  /** Tocco sulla metà destra/sinistra della foto: foto successiva/precedente */
  changePhoto(step: 1 | -1, card: HouseCard) {
    const last = card.house.photos.length - 1;
    this.photoIndex.update((i) => Math.max(0, Math.min(last, i + step)));
  }

  cardKey(card: FeedCard): string {
    return card.kind === 'house' ? card.house.id : card.seeker.id;
  }

  readonly avatarColor = avatarColor;

  isShared(interest: string, shared: string[]): boolean {
    return shared.some((s) => s.toLowerCase() === interest.toLowerCase());
  }

  /** Le caratteristiche della casa, in etichette brevi */
  houseTags(card: HouseCard): string[] {
    const h = card.house;
    const r = h.house_rules ?? {};
    const tags: string[] = [];
    if (h.shared_dinners === 'spesso') tags.push('Cene insieme spesso');
    if (h.shared_dinners === 'a volte') tags.push('Cene insieme a volte');
    if (h.shared_dinners === 'mai') tags.push('Ognuno cucina per sé');
    if (r.fumo === false) tags.push('Non fumatori');
    if (r.fumo === true) tags.push('Si può fumare');
    if (r.animali === true) tags.push('Animali ok');
    if (r.ospiti === 'spesso') tags.push('Ospiti benvenuti');
    if (r.ospiti === 'raramente') tags.push('Pochi ospiti');
    return tags;
  }

  /** Le abitudini del cercatore, in etichette brevi */
  habitTags(habits: SeekerCard['seeker']['habits'] | null | undefined): string[] {
    if (!habits) return [];
    const tags: string[] = [];
    const pulizia = ['', 'Zen sul disordine', 'Easy', 'Ordine nella media', 'Preciso', 'Maniaco dell\'ordine'];
    if (habits.pulizia) tags.push(pulizia[habits.pulizia]);
    if (habits.orari === 'mattiniero') tags.push('Mattiniero');
    if (habits.orari === 'notturno') tags.push('Nottambulo');
    if (habits.orari === 'flessibile') tags.push('Orari flessibili');
    if (habits.fumo === true) tags.push('Fuma');
    if (habits.fumo === false) tags.push('Non fuma');
    if (habits.animali === true) tags.push('Ha animali');
    if (habits.ospiti === 'spesso') tags.push('Ospiti spesso');
    return tags;
  }

  // ---------- Segnala dalla card ----------
  private safety = inject(SafetyService);
  readonly reasons = REPORT_REASONS;
  readonly reporting = signal<FeedCard | null>(null);
  readonly reason = signal<ReportReason | null>(null);
  readonly details = signal('');
  readonly reportBusy = signal(false);
  readonly reportError = signal<string | null>(null);
  readonly reportCode = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  private noticeTimer?: ReturnType<typeof setTimeout>;
  private showNotice(text: string) {
    this.notice.set(text);
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.notice.set(null), 4000);
  }

  openReport(card: FeedCard) {
    this.reason.set(null);
    this.details.set('');
    this.reportError.set(null);
    this.reportCode.set(null);
    this.reporting.set(card);
  }

  closeReport() {
    if (!this.reportBusy()) this.reporting.set(null);
  }

  async sendReport(card: FeedCard) {
    const me = this.profiles.profile();
    const reason = this.reason();
    if (!me || !reason || this.reportBusy()) return;
    const houseId = card.kind === 'house' ? card.house.id : this.myHouse()?.id;
    const seekerId = card.kind === 'house' ? me.id : card.seeker.id;
    if (!houseId) return;

    this.reportBusy.set(true);
    this.reportError.set(null);
    this.reportCode.set(null);
    try {
      await this.safety.block(houseId, seekerId, reason, this.details().trim());
      // Via la card dal mazzo
      this.cards.update((list) => list.filter((c) => this.cardKey(c) !== this.cardKey(card)));
      this.photoIndex.set(0);
      this.reporting.set(null);
      this.showNotice('Segnalazione inviata, grazie! Non la vedrai più.');
      if (this.cards().length === 0) await this.load();
    } catch (e) {
      this.reportCode.set(errorCode(e));
      this.reportError.set('Non ci sono riuscito. Controlla la connessione e riprova.');
    } finally {
      this.reportBusy.set(false);
    }
  }

  closeMatch() {
    this.match.set(null);
  }

  ngOnDestroy() {
    this.shell.leave();
  }
}
