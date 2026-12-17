import { Component, effect, inject, untracked } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth';
import { PushService } from './core/push';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
export class App {
  private auth = inject(AuthService);
  private push = inject(PushService);

  constructor() {
    // Quando qualcuno entra, se il dispositivo era iscritto alle notifiche
    // lo associamo a lui (utile se sullo stesso telefono cambia utente)
    effect(() => {
      const userId = this.auth.user()?.id;
      if (userId) untracked(() => this.push.resync().catch(() => undefined));
    });
  }
}
