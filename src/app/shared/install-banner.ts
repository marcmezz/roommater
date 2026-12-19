import { Component, inject } from '@angular/core';
import { InstallService } from '../core/install';

/** Banner "Aggiungi Roommater alla Home" (Android: pulsante, iPhone: istruzioni) */
@Component({
  selector: 'app-install-banner',
  template: `
    @if (install.showBanner()) {
      <aside class="banner" aria-label="Installa Roommater">
        <img class="banner__icon" src="icons/icon-96x96.png" alt="" width="44" height="44" />
        <div class="banner__text">
          <strong>Aggiungi Roommater alla Home</strong>
          @if (install.mode() === 'prompt') {
            <span>Si apre come un'app e ti avvisa quando scatta un match.</span>
          } @else {
            <span>
              Tocca
              <svg class="share" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Condividi">
                <path d="M12 3v12" /><path d="M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
              </svg>
              e poi <em>"Aggiungi alla schermata Home"</em>.
            </span>
          }
        </div>
        @if (install.mode() === 'prompt') {
          <button type="button" class="rm-btn rm-btn--primary banner__cta" (click)="install.install()">Installa</button>
        }
        <button type="button" class="banner__close" aria-label="Non ora" (click)="install.dismiss()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </aside>
    }
  `,
  styles: `
    .banner {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 6px 10px 12px;
      border-radius: 20px;
      background: var(--rm-surface);
      box-shadow: 0 4px 14px rgba(91, 58, 35, 0.12);
      border: 1.5px solid #EBDCCB;
    }
    .banner__icon { width: 44px; height: 44px; border-radius: 12px; flex-shrink: 0; }
    .banner__text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; font-size: 13px; line-height: 1.35; color: var(--rm-hazel); font-weight: 600; }
    .banner__text strong { font-size: 14px; color: var(--rm-cocoa); font-weight: 800; }
    .banner__text em { font-style: normal; font-weight: 800; color: var(--rm-cocoa); }
    .share { vertical-align: -3px; color: #2F6FDB; }
    .banner__cta { height: 40px; padding: 0 16px; font-size: 14px; flex-shrink: 0; }
    .banner__close {
      width: 44px; height: 44px; flex-shrink: 0;
      border: none; background: none; color: var(--rm-hazel);
      display: flex; align-items: center; justify-content: center;
    }
  `,
})
export class InstallBanner {
  readonly install = inject(InstallService);
}
