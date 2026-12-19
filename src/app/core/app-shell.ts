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

  constructor() {
    // Rete di sicurezza contro lo "scivolamento di lato" su iPhone: Safari a volte
    // sposta di lato un contenitore anche se ha overflow-x: hidden (es. quando
    // tocchi un campo). Qualunque contenitore che non deve scorrere di lato
    // viene rimesso al suo posto all'istante.
    document.addEventListener(
      'scroll',
      (event) => {
        const el = event.target;
        if (el instanceof Element) {
          if (el.scrollLeft !== 0) {
            const ox = getComputedStyle(el).overflowX;
            if (ox === 'hidden' || ox === 'clip') el.scrollLeft = 0;
          }
        } else if (window.scrollX !== 0) {
          window.scrollTo(0, window.scrollY);
        }
      },
      { capture: true, passive: true },
    );
  }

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
