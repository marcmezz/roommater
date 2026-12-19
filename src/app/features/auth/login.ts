import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth';
import { InstallBanner } from '../../shared/install-banner';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, InstallBanner],
  template: `
    <main class="page">
      @if (notice) {
        <p class="notice" role="status">{{ notice }}</p>
      }
      <app-install-banner class="install" />
      <div class="brand">
        <svg width="56" height="56" viewBox="0 0 32 32" aria-hidden="true">
          <path d="M4 15 16 5l12 10v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" fill="#B5502F" />
          <path d="M16 25s-5-3.2-5-6.6A2.7 2.7 0 0 1 16 17a2.7 2.7 0 0 1 5 1.4c0 3.4-5 6.6-5 6.6Z" fill="#FBF4EA" />
        </svg>
        <h1>Roommater</h1>
        <p class="tagline">La casa giusta, con le persone giuste.</p>
        <a routerLink="/benvenuto" class="what">Cos'è Roommater?</a>
      </div>

      <form class="card" [formGroup]="form" (ngSubmit)="submit()">
        <h2>{{ mode() === 'login' ? 'Bentornato!' : 'Crea il tuo account' }}</h2>

        <label class="field">
          <span>Email</span>
          <input type="email" formControlName="email" autocomplete="email" placeholder="nome@email.it" />
          @if (form.controls.email.touched && form.controls.email.invalid) {
            <small class="hint">Inserisci un'email valida</small>
          }
        </label>

        <label class="field">
          <span>Password</span>
          <input
            type="password"
            formControlName="password"
            [attr.autocomplete]="mode() === 'login' ? 'current-password' : 'new-password'"
            placeholder="Almeno 6 caratteri"
          />
          @if (form.controls.password.touched && form.controls.password.invalid) {
            <small class="hint">Almeno 6 caratteri</small>
          }
        </label>

        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }

        <button class="rm-btn rm-btn--primary submit" type="submit" [disabled]="loading()">
          {{ loading() ? 'Un attimo…' : mode() === 'login' ? 'Entra' : 'Registrati' }}
        </button>

        @if (mode() === 'signup') {
          <p class="legal">Registrandoti dichiari di avere almeno 18 anni e di aver letto l'<a routerLink="/privacy">informativa privacy</a>.</p>
        }

        <p class="switch">
          {{ mode() === 'login' ? 'Prima volta qui?' : 'Hai già un account?' }}
          <button type="button" class="link" (click)="toggleMode()">
            {{ mode() === 'login' ? 'Registrati' : 'Accedi' }}
          </button>
        </p>
      </form>
    </main>
  `,
  styles: `
    .page {
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 28px;
      padding: 32px 20px;
    }
    .install { display: block; width: 100%; max-width: 400px; }
    .notice { width: 100%; max-width: 400px; margin: 0; padding: 12px 16px; border-radius: 16px; background: #E3EBDC; color: #3F5634; font-weight: 700; text-align: center; }
    .legal { margin: -4px 0 0; font-size: 13px; color: var(--rm-hazel); text-align: center; }
    .legal a { color: var(--rm-terracotta); font-weight: 700; }
    .install:empty { display: none; }
    .brand { text-align: center; }
    .brand h1 { font-size: 36px; margin-top: 8px; }
    .what { display: inline-block; margin-top: 10px; font-size: 14px; font-weight: 800; color: var(--rm-terracotta); }
    .tagline { margin: 6px 0 0; color: var(--rm-hazel); font-size: 16px; font-weight: 600; }
    .card {
      width: 100%;
      max-width: 400px;
      background: var(--rm-surface);
      border-radius: var(--rm-radius-card);
      box-shadow: var(--rm-shadow-card);
      padding: 28px 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .card h2 { font-size: 24px; }
    .field { display: flex; flex-direction: column; gap: 6px; font-weight: 700; font-size: 14px; }
    .field input {
      height: 50px;
      padding: 0 16px;
      border-radius: var(--rm-radius-field);
      border: 1.5px solid var(--rm-border);
      background: var(--rm-cream);
      font: inherit;
      font-weight: 600;
      font-size: 16px;
      color: var(--rm-cocoa);
      outline: none;
      transition: border-color 0.15s ease;
    }
    .field input:focus { border-color: var(--rm-terracotta); }
    .hint { color: var(--rm-terracotta-dark); font-weight: 600; }
    .error {
      margin: 0;
      padding: 10px 14px;
      border-radius: 12px;
      background: #FBE3DA;
      color: #8A3520;
      font-weight: 700;
      font-size: 14px;
    }
    .submit { width: 100%; margin-top: 4px; }
    .switch { margin: 0; text-align: center; color: var(--rm-hazel); font-weight: 600; }
    .link {
      background: none;
      border: none;
      padding: 4px;
      color: var(--rm-terracotta);
      font-weight: 800;
      font-size: inherit;
      text-decoration: underline;
    }
  `,
})
export class Login {
  /** Messaggio di saluto (es. dopo aver eliminato l'account) */
  readonly notice: string | null = (history.state as { notice?: string } | null)?.notice ?? null;

  private auth = inject(AuthService);
  private router = inject(Router);

  // Dalla pagina di presentazione "Inizia" arriva con ?registrati
  mode = signal<'login' | 'signup'>(
    inject(ActivatedRoute).snapshot.queryParamMap.has('registrati') ? 'signup' : 'login',
  );
  loading = signal(false);
  error = signal<string | null>(null);

  form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  toggleMode() {
    this.mode.update((m) => (m === 'login' ? 'signup' : 'login'));
    this.error.set(null);
  }

  async submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);

    const { email, password } = this.form.getRawValue();
    const { error } =
      this.mode() === 'login'
        ? await this.auth.signIn(email, password)
        : await this.auth.signUp(email, password);

    this.loading.set(false);

    if (error) {
      this.error.set(this.friendlyError(error.message));
      return;
    }
    this.router.navigateByUrl('/');
  }

  private friendlyError(message: string): string {
    if (message.includes('Invalid login credentials')) return 'Email o password non corretti.';
    if (message.includes('already registered')) return 'Esiste già un account con questa email.';
    if (message.includes('rate limit')) return 'Troppi tentativi, riprova tra qualche minuto.';
    return 'Qualcosa è andato storto. Riprova.';
  }
}