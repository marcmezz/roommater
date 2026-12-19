import { Component, computed, ElementRef, inject, OnDestroy, OnInit, signal, viewChild } from '@angular/core';
import { AppShell } from '../../core/app-shell';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth';
import { MatchesService, MatchSummary, Message } from '../../core/matches';
import { UnreadService } from '../../core/unread';
import { errorCode } from '../../core/errors';
import { REPORT_REASONS, ReportReason, SafetyService } from '../../core/safety';

/** Un messaggio pronto da mostrare */
interface Bubble {
  message: Message;
  mine: boolean;
  senderName: string;
  /** Mostra il nome sopra al fumetto (chat di gruppo, primo di una serie) */
  showName: boolean;
  /** Mostra la data sopra al fumetto (primo messaggio di un nuovo giorno) */
  dayLabel: string | null;
}

@Component({
  selector: 'app-chat',
  imports: [RouterLink],
  templateUrl: './chat.html',
  styleUrl: './chat.scss',
})
export class Chat implements OnInit, OnDestroy {
  private shell = inject(AppShell);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * Tastiera aperta: la chat prende l'altezza dello spazio davvero visibile
   * (intestazione ferma in alto, scrittura appena sopra la tastiera).
   */
  private onViewport = () => {
    const vv = window.visualViewport;
    if (!vv) return;
    const el = this.host.nativeElement;
    el.style.setProperty('--chat-height', `${vv.height}px`);
    el.style.setProperty('--chat-offset', `${vv.offsetTop}px`);
    this.scrollToBottom();
  };

  /** L'id del match, preso dall'URL /chat/:id */
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  private service = inject(MatchesService);
  private auth = inject(AuthService);
  private unread = inject(UnreadService);
  private scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  readonly match = signal<MatchSummary | null>(null);
  readonly messages = signal<Message[]>([]);
  readonly draft = signal('');
  readonly loading = signal(true);
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);

  // ---------- Blocca / segnala ----------
  private safety = inject(SafetyService);
  private router = inject(Router);
  readonly reasons = REPORT_REASONS;
  readonly sheet = signal<'menu' | 'block' | 'report' | null>(null);
  readonly reason = signal<ReportReason | null>(null);
  readonly details = signal('');
  readonly blocking = signal(false);
  readonly sheetError = signal<string | null>(null);
  readonly sheetCode = signal<string | null>(null);

  /** L'altra parte: la casa se cerco, il cercatore se offro */
  readonly otherName = computed(() => {
    const m = this.match();
    if (!m) return '';
    return m.iAmSeeker ? m.house.title : m.seeker.display_name;
  });

  readonly blockNote = computed(() => {
    const m = this.match();
    if (!m) return '';
    return m.iAmSeeker
      ? 'La chat sparirà per tutti e questa casa non ti comparirà più.'
      : `La chat sparirà per tutti i coinquilini e ${m.seeker.display_name} non comparirà più tra i candidati della casa.`;
  });

  private stopListening: (() => void) | null = null;
  /**
   * Finché la chat è aperta e visibile la segno come letta ogni 15 secondi:
   * così il server sa che sono qui e non mi manda la notifica dei messaggi.
   */
  private heartbeat: ReturnType<typeof setInterval> | null = null;

  /**
   * App in primo piano con la chat aperta: segno come letto (e "sono qui").
   * App in background: dico subito al server che non sto più guardando.
   */
  private onVisible = () => {
    const match = this.match();
    if (!match) return;
    if (document.visibilityState === 'visible') this.unread.markRead(match.id);
    else this.unread.leaveChat(match.id);
  };

  readonly bubbles = computed<Bubble[]>(() => {
    const match = this.match();
    const me = this.auth.user()?.id;
    if (!match) return [];

    const names = new Map([match.seeker, ...match.housemates].map((p) => [p.id, p.display_name]));
    const isGroup = match.housemates.length + 1 > 2;

    return this.messages().map((message, i, all) => {
      const prev = all[i - 1];
      const mine = message.sender_id === me;
      const day = dayLabel(message.created_at);
      return {
        message,
        mine,
        senderName: names.get(message.sender_id) ?? 'Utente',
        showName: isGroup && !mine && prev?.sender_id !== message.sender_id,
        dayLabel: !prev || dayLabel(prev.created_at) !== day ? day : null,
      };
    });
  });

  async ngOnInit() {
    this.shell.enter();
    window.visualViewport?.addEventListener('resize', this.onViewport);
    window.visualViewport?.addEventListener('scroll', this.onViewport);
    this.onViewport();
    try {
      const match = await this.service.get(this.id);
      if (!match) {
        this.error.set('Questa conversazione non esiste o non è tua.');
        return;
      }
      this.match.set(match);
      this.messages.set(await this.service.messages(match.id));
      this.scrollToBottom();
      this.unread.markRead(match.id);

      this.stopListening = this.service.listen(match.id, (message) => this.add(message));
      document.addEventListener('visibilitychange', this.onVisible);
      this.heartbeat = setInterval(() => {
        if (document.visibilityState === 'visible') this.onVisible();
      }, 15_000);
    } catch {
      this.error.set('Non riesco a caricare la chat. Riprova tra un attimo.');
    } finally {
      this.loading.set(false);
    }
  }

  ngOnDestroy() {
    this.shell.leave();
    window.visualViewport?.removeEventListener('resize', this.onViewport);
    window.visualViewport?.removeEventListener('scroll', this.onViewport);
    this.stopListening?.();
    document.removeEventListener('visibilitychange', this.onVisible);
    if (this.heartbeat) clearInterval(this.heartbeat);
    const match = this.match();
    if (match) this.unread.leaveChat(match.id);
  }

  async send() {
    const body = this.draft().trim();
    const match = this.match();
    if (!body || !match || this.sending()) return;

    this.sending.set(true);
    this.error.set(null);
    try {
      const message = await this.service.send(match.id, body);
      this.draft.set('');
      this.add(message);
    } catch {
      const still = await this.service.get(match.id).catch(() => match);
      this.error.set(still ? 'Messaggio non inviato. Riprova.' : 'Questa chat non è più disponibile.');
    } finally {
      this.sending.set(false);
    }
  }

  openSheet(s: 'menu' | 'block' | 'report') {
    this.sheetError.set(null);
    this.sheetCode.set(null);
    this.sheet.set(s);
  }

  closeSheet() {
    if (!this.blocking()) this.sheet.set(null);
  }

  async block(reason: ReportReason | null) {
    const m = this.match();
    if (!m || this.blocking()) return;
    this.blocking.set(true);
    this.sheetError.set(null);
    this.sheetCode.set(null);
    try {
      await this.safety.block(m.house.id, m.seeker.id, reason, this.details().trim());
      this.unread.refresh();
      this.router.navigate(['/match'], { state: { notice: reason ? 'Segnalazione inviata, grazie. La chat è stata chiusa.' : 'Fatto: la chat è stata chiusa.' } });
    } catch (e) {
      this.sheetCode.set(errorCode(e));
      this.sheetError.set('Non ci sono riuscito. Controlla la connessione e riprova.');
      this.blocking.set(false);
    }
  }

  /** Invio con Enter, a capo con Shift+Enter */
  onKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  time(iso: string): string {
    return new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  }

  /** Aggiunge un messaggio evitando i doppioni (il nostro arriva anche dal realtime) */
  private add(message: Message) {
    if (this.messages().some((m) => m.id === message.id)) return;
    this.messages.update((list) => [...list, message]);
    this.scrollToBottom();
    // Sono dentro la chat: quello che arriva lo sto leggendo
    if (document.visibilityState === 'visible') this.unread.markRead(message.match_id);
  }

  private scrollToBottom() {
    // aspettiamo che Angular disegni il nuovo messaggio
    setTimeout(() => {
      const el = this.scroller()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }
}

function dayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Oggi';
  if (date.toDateString() === yesterday.toDateString()) return 'Ieri';
  return date.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
}
