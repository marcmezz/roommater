import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { UnreadService } from '../core/unread';

@Component({
  selector: 'app-bottom-nav',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="nav" aria-label="Navigazione principale">
      <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" ariaCurrentWhenActive="page">
        <span class="pill">
          <!-- Il mazzo di card da sfogliare: vuoto da spento, pieno da acceso -->
          <svg class="off" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="5" width="11" height="15" rx="2.5" transform="rotate(-10 9 12.5)" fill="none" stroke="currentColor" stroke-width="2" />
            <rect x="8.5" y="3.5" width="12" height="16" rx="2.5" fill="var(--rm-surface)" stroke="currentColor" stroke-width="2" />
            <path d="M14.5 14.6s-2.4-1.5-2.4-3.2a1.3 1.3 0 0 1 2.4-.7 1.3 1.3 0 0 1 2.4.7c0 1.7-2.4 3.2-2.4 3.2Z" fill="currentColor" />
          </svg>
          <svg class="on" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="5" width="11" height="15" rx="2.5" transform="rotate(-10 9 12.5)" fill="none" stroke="currentColor" stroke-width="2" />
            <rect x="8.5" y="3.5" width="12" height="16" rx="2.5" fill="currentColor" stroke="currentColor" stroke-width="2" />
            <path d="M14.5 14.6s-2.4-1.5-2.4-3.2a1.3 1.3 0 0 1 2.4-.7 1.3 1.3 0 0 1 2.4.7c0 1.7-2.4 3.2-2.4 3.2Z" fill="var(--rm-sand)" />
          </svg>
        </span>
        Scopri
      </a>
      <a routerLink="/match" routerLinkActive="active" ariaCurrentWhenActive="page">
        @if (unread.count() > 0) {
          <span class="badge" [attr.aria-label]="unread.count() + ' non letti'">{{ unread.count() > 9 ? '9+' : unread.count() }}</span>
        }
        <span class="pill">
          <!-- La chat nata da un match -->
          <svg class="off" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 5h16v11H9l-5 4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
            <path d="M12 13.4s-2.6-1.6-2.6-3.4a1.4 1.4 0 0 1 2.6-.8 1.4 1.4 0 0 1 2.6.8c0 1.8-2.6 3.4-2.6 3.4Z" fill="currentColor" />
          </svg>
          <svg class="on" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 5h16v11H9l-5 4Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
            <path d="M12 13.4s-2.6-1.6-2.6-3.4a1.4 1.4 0 0 1 2.6-.8 1.4 1.4 0 0 1 2.6.8c0 1.8-2.6 3.4-2.6 3.4Z" fill="var(--rm-sand)" />
          </svg>
        </span>
        Match
      </a>
      <a routerLink="/profilo" routerLinkActive="active" ariaCurrentWhenActive="page">
        <span class="pill">
          <svg class="off" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
          </svg>
          <svg class="on" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4" fill="currentColor" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6Z" fill="currentColor" />
          </svg>
        </span>
        Profilo
      </a>
    </nav>
  `,
  styles: `
    .nav {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      border-top: 1px solid #EBDCCB;
      background: var(--rm-surface);
      padding: 6px 6px calc(10px + env(safe-area-inset-bottom));
    }
    a {
      min-height: 48px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      text-decoration: none;
      color: var(--rm-hazel);
      font-size: 12px;
      font-weight: 700;
    }
    a { position: relative; }
    .badge {
      position: absolute;
      top: 0;
      left: calc(50% + 8px);
      min-width: 20px;
      height: 20px;
      padding: 0 6px;
      border-radius: 999px;
      background: var(--rm-terracotta);
      color: var(--rm-surface);
      border: 2px solid var(--rm-surface);
      font-size: 11px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
    }
    // La "pillola" dietro l'icona: si colora sulla scheda attiva
    .pill {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 56px;
      height: 30px;
      border-radius: 999px;
      transition: background-color 0.2s ease;
    }
    .on { display: none; }
    a.active {
      color: var(--rm-terracotta);
      font-weight: 800;
      .pill { background: var(--rm-sand); }
      .on { display: block; }
      .off { display: none; }
    }
  `,
})
export class BottomNav {
  readonly unread = inject(UnreadService);
}
