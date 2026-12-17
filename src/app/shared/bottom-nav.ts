import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-bottom-nav',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="nav" aria-label="Navigazione principale">
      <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" ariaCurrentWhenActive="page">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
          <rect x="5" y="3" width="14" height="18" rx="3" />
        </svg>
        Scopri
      </a>
      <a routerLink="/match" routerLinkActive="active" ariaCurrentWhenActive="page">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 5h16v11H9l-5 4Z" />
        </svg>
        Match
      </a>
      <a routerLink="/profilo" routerLinkActive="active" ariaCurrentWhenActive="page">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
        </svg>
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
    a.active {
      color: var(--rm-terracotta);
      font-weight: 800;
    }
  `,
})
export class BottomNav {}
