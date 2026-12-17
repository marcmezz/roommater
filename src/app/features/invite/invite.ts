import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth';
import { InvitePreview, InviteService } from '../../core/invites';
import { ProfileService } from '../../core/profile';
import { joinNames } from '../../core/matches';

type State = 'loading' | 'guest' | 'invalid' | 'member' | 'ready' | 'error';

/**
 * Pagina del link d'invito: /invito/:code
 * - non loggato → invito a entrare o registrarsi (il codice resta in sospeso)
 * - loggato senza profilo → prima l'onboarding
 * - loggato con profilo → anteprima della casa e "Entra nella casa"
 */
@Component({
  selector: 'app-invite',
  imports: [RouterLink],
  templateUrl: './invite.html',
  styleUrl: './invite.scss',
})
export class Invite implements OnInit {
  private invites = inject(InviteService);
  private auth = inject(AuthService);
  private profiles = inject(ProfileService);
  private router = inject(Router);
  private code = (inject(ActivatedRoute).snapshot.paramMap.get('code') ?? '').toUpperCase();

  readonly state = signal<State>('loading');
  readonly preview = signal<InvitePreview | null>(null);
  readonly joining = signal(false);
  readonly error = signal<string | null>(null);

  readonly isSeeker = computed(() => this.profiles.profile()?.role === 'seeker');
  readonly members = computed(() => joinNames(this.preview()?.members ?? []));

  async ngOnInit() {
    this.invites.pending = this.code;

    await this.auth.ready;
    if (!this.auth.user()) {
      this.state.set('guest');
      return;
    }

    try {
      const profile = await this.profiles.load();
      if (!profile?.onboarding_completed) {
        await this.router.navigateByUrl('/onboarding');
        return;
      }

      const preview = await this.invites.preview(this.code);
      this.preview.set(preview);
      if (!preview) {
        this.invites.pending = null;
        this.state.set('invalid');
      } else if (preview.already_member) {
        this.invites.pending = null;
        this.state.set('member');
      } else {
        this.state.set('ready');
      }
    } catch {
      this.state.set('error');
    }
  }

  async join() {
    this.joining.set(true);
    this.error.set(null);
    try {
      await this.invites.accept(this.code);
      this.invites.pending = null;
      await this.profiles.refresh(); // il ruolo potrebbe essere cambiato
      await this.router.navigateByUrl('/');
    } catch {
      this.error.set("Non sono riuscito a farti entrare. L'invito potrebbe essere scaduto: chiedine uno nuovo.");
    } finally {
      this.joining.set(false);
    }
  }

  /** Non mi interessa: dimentico l'invito */
  dismiss() {
    this.invites.pending = null;
    this.router.navigateByUrl('/');
  }
}
