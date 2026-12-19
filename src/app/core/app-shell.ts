import { Injectable } from '@angular/core';

/**
 * Schermate "app" (Scopri, Match, Profilo, Chat): la pagina è bloccata e
 * scorre solo il contenuto centrale. Così su iPhone, trascinando oltre i bordi,
 * non rimbalza tutto (barra in basso e intestazione restano ferme).
 *
 * Le altre pagine (login, onboarding, moduli lunghi) scorrono normalmente.
 */
@Injectable({ providedIn: 'root' })
export class AppShell {
  private count = 0;

  enter() {
    this.count++;
    document.documentElement.classList.add('rm-shell');
  }

  leave() {
    this.count = Math.max(0, this.count - 1);
    // Aspettiamo un attimo: se la pagina successiva è anche lei "app", non c'è salto
    setTimeout(() => {
      if (this.count === 0) document.documentElement.classList.remove('rm-shell');
    });
  }
}
