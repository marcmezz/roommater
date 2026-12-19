import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { AppShell } from '../../core/app-shell';
import { RouterLink } from '@angular/router';
import { MatchesService, MatchSummary } from '../../core/matches';
import { UnreadService } from '../../core/unread';
import { Avatar } from '../../shared/avatar';
import { BottomNav } from '../../shared/bottom-nav';

@Component({
  selector: 'app-matches',
  imports: [RouterLink, BottomNav, Avatar],
  template: `
    <main class="page">
      <header class="topbar"><h1>I tuoi match</h1></header>
      @if (notice) {
        <p class="notice" role="status">{{ notice }}</p>
      }

      <section class="list">
        @if (loading()) {
          <p class="lead state">Un attimo…</p>
        } @else if (error()) {
          <p class="error-box" role="alert">{{ error() }}</p>
        } @else if (matches().length === 0) {
          <div class="state">
            <h2>Ancora nessun match</h2>
            <p class="lead">Quando vi piacerete a vicenda, la conversazione comparirà qui.</p>
            <a routerLink="/" class="rm-btn rm-btn--primary">Vai a scoprire</a>
          </div>
        } @else {
          <ul>
            @for (m of matches(); track m.id) {
              <li>
                <a class="row" [class.row--unread]="unread.ids().has(m.id)" [routerLink]="['/chat', m.id]">
                  @if (m.iAmSeeker && m.house.photos.length > 0) {
                    <img class="thumb" [src]="m.house.photos[0]" alt="" />
                  } @else if (!m.iAmSeeker) {
                    <app-avatar class="thumb-avatar" [name]="m.seeker.display_name" [url]="m.seeker.avatar_url" [size]="60" />
                  } @else {
                    <app-avatar class="thumb-avatar" [name]="m.title" [url]="m.housemates[0]?.avatar_url ?? null" [size]="60" />
                  }
                  <span class="row__text">
                    <strong>{{ m.title }}</strong>
                    <span class="row__house">{{ m.house.title }}</span>
                    <span class="row__last" [class.row__last--new]="!m.lastMessage">
                      {{ m.lastMessage ? m.lastMessage.body : 'Nuovo match! Rompi il ghiaccio' }}
                    </span>
                  </span>
                  @if (unread.ids().has(m.id)) {
                    <span class="dot" aria-label="Non letto"></span>
                  }
                </a>
              </li>
            }
          </ul>
        }
      </section>

      <app-bottom-nav />
    </main>
  `,
  styles: `
    .page { height: 100dvh; overflow: hidden; max-width: 480px; margin: 0 auto; display: flex; flex-direction: column; }
    .topbar { padding: 20px 20px 8px; }
    .topbar h1 { font-size: 28px; }
    .notice { margin: 4px 16px 0; padding: 10px 14px; border-radius: 14px; background: #E3EBDC; color: #3F5634; font-size: 14px; font-weight: 700; }
    .list { flex: 1; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; padding: 8px 16px 16px; }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
    .row {
      display: flex; align-items: center; gap: 14px; padding: 12px;
      background: var(--rm-surface); border-radius: 20px; text-decoration: none; color: var(--rm-cocoa);
      box-shadow: 0 4px 14px rgba(91, 58, 35, 0.08);
    }
    .thumb { width: 60px; height: 60px; flex-shrink: 0; border-radius: 16px; object-fit: cover; }
    .thumb-avatar { flex-shrink: 0; }
    .row--unread .row__last { font-weight: 800; color: var(--rm-cocoa); }
    .dot { width: 12px; height: 12px; margin-left: auto; flex-shrink: 0; border-radius: 50%; background: var(--rm-terracotta); }
    .row__text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .row__text strong { font-size: 16px; font-weight: 800; }
    .row__house, .row__last { font-size: 14px; color: var(--rm-hazel); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row__last { color: var(--rm-cocoa); font-weight: 600; }
    .row__last--new { color: var(--rm-sage); font-weight: 800; }
    .state { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; padding: 24px; }
    .state .rm-btn { margin-top: 8px; text-decoration: none; }
  `,
})
export class Matches implements OnInit, OnDestroy {
  private shell = inject(AppShell);

  private service = inject(MatchesService);
  readonly unread = inject(UnreadService);

  readonly matches = signal<MatchSummary[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  /** Messaggio di ritorno dalla chat (es. dopo un blocco) */
  readonly notice: string | null = (history.state as { notice?: string } | null)?.notice ?? null;

  async ngOnInit() {
    this.shell.enter();
    this.unread.refresh();
    try {
      this.matches.set(await this.service.list());
    } catch {
      this.error.set('Non riesco a caricare i match. Riprova tra un attimo.');
    } finally {
      this.loading.set(false);
    }
  }

  ngOnDestroy() {
    this.shell.leave();
  }
}
