import { Component, effect, inject, untracked } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppShell } from './core/app-shell';
import { AuthService } from './core/auth';
import { InstallService } from './core/install';
import { PushService } from './core/push';
import { UnreadService } from './core/unread';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
export class App {
  private auth = inject(AuthService);
  private push = inject(PushService);
  private unread = inject(UnreadService);
  // Avviato subito: l'evento "installabile" del browser arriva presto e va catturato
  private install = inject(InstallService);
  // Attiva da subito la protezione contro lo scorrimento di lato
  private shell = inject(AppShell);

  constructor() {
    // Quando qualcuno entra, se il dispositivo era iscritto alle notifiche
    // lo associamo a lui (utile se sullo stesso telefono cambia utente)
    // Chi entra: conteggio dei non letti in tempo reale. Chi esce: numerino azzerato.
    effect(() => {
      const userId = this.auth.user()?.id;
      untracked(() => {
        if (userId) {
          this.push.resync().catch(() => undefined);
          this.unread.start(userId);
        } else {
          this.unread.stop();
        }
      });
    });
  }
}
