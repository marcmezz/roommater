import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** La pagina di presentazione: la vede chi apre Roommater senza account */
@Component({
  selector: 'app-landing',
  imports: [RouterLink],
  template: `
    <main class="page">
      <header class="top">
        <span class="logo">
          <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M4 15 16 5l12 10v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" fill="#B5502F" />
            <path d="M16 25s-5-3.2-5-6.6A2.7 2.7 0 0 1 16 17a2.7 2.7 0 0 1 5 1.4c0 3.4-5 6.6-5 6.6Z" fill="#FBF4EA" />
          </svg>
          Roommater
        </span>
        <a routerLink="/login" class="top__login">Accedi</a>
      </header>

      <section class="hero">
        <p class="kicker">Torino · stanze e coinquilini</p>
        <h1>Il coinquilino giusto si sceglie <em>insieme</em>.</h1>
        <p class="lead">
          Chi cerca una stanza e chi ci vive già si scelgono a vicenda, come in un match.
          Niente annunci al buio: prima di entrare sai con chi vivrai.
        </p>
        <div class="cta">
          <a routerLink="/login" [queryParams]="{ registrati: 1 }" class="rm-btn rm-btn--primary">Inizia, è gratis</a>
          <a routerLink="/login" class="rm-btn rm-btn--ghost">Ho già un account</a>
        </div>

        <!-- Una mini card d'esempio -->
        <div class="demo" aria-hidden="true">
          <div class="demo__photo">
            <span class="demo__badge">Affinità 92%</span>
          </div>
          <div class="demo__body">
            <strong>Stanza luminosa a San Salvario</strong>
            <span>420 € / mese · Giulia, 26 e Luca, 28</span>
            <ul>
              <li>Tutti mattinieri</li>
              <li>3 interessi in comune</li>
              <li>Sull'ordine la pensate allo stesso modo</li>
            </ul>
          </div>
        </div>
      </section>

      <section class="block">
        <h2>Come funziona</h2>
        <ol class="steps">
          <li>
            <span class="num">1</span>
            <div>
              <strong>Racconta chi sei</strong>
              <p>Interessi, orari, quanto tieni all'ordine, budget e quartieri. Due minuti.</p>
            </div>
          </li>
          <li>
            <span class="num">2</span>
            <div>
              <strong>Scorri e bussa</strong>
              <p>Ti mostriamo prima chi è più compatibile con te, e ti diciamo il perché.</p>
            </div>
          </li>
          <li>
            <span class="num">3</span>
            <div>
              <strong>Match e chat di gruppo</strong>
              <p>Quando vi piacete a vicenda si apre la chat con tutta la casa. Poi la visita!</p>
            </div>
          </li>
        </ol>
      </section>

      <section class="two">
        <div class="side">
          <h3>Cerchi una stanza?</h3>
          <p>Vedi chi ci vive già, cosa fa e che abitudini ha. Scegli le persone, non solo i metri quadri.</p>
        </div>
        <div class="side side--sage">
          <h3>Hai una stanza libera?</h3>
          <p>Invita i coinquilini: decidete tutti insieme chi far entrare, con un "Busso!" a testa.</p>
        </div>
      </section>

      <section class="block trust">
        <h2>Tranquilli, si sta bene</h2>
        <ul>
          <li>Mai l'indirizzo esatto: solo il quartiere, finché non vi conoscete.</li>
          <li>Segnala o blocca chiunque con un tocco.</li>
          <li>Solo maggiorenni. Niente pubblicità, i tuoi dati non si vendono.</li>
        </ul>
      </section>

      <section class="final">
        <h2>Pronto a trovare casa?</h2>
        <a routerLink="/login" [queryParams]="{ registrati: 1 }" class="rm-btn rm-btn--primary">Crea il tuo profilo</a>
      </section>

      <footer class="foot">
        <a routerLink="/privacy">Privacy</a>
        <span>Fatto a Torino con ♥</span>
      </footer>
    </main>
  `,
  styles: `
    .page { max-width: 560px; margin: 0 auto; padding: 16px 20px 32px; display: flex; flex-direction: column; gap: 28px; }
    .top { display: flex; align-items: center; justify-content: space-between; }
    .logo { display: flex; align-items: center; gap: 8px; font-family: 'Fraunces', serif; font-weight: 700; font-size: 22px; }
    .top__login { font-weight: 800; color: var(--rm-terracotta); text-decoration: none; padding: 10px 4px; }

    .hero { display: flex; flex-direction: column; gap: 14px; padding-top: 8px; }
    .kicker { margin: 0; font-size: 13px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--rm-sage); }
    h1 { font-size: 38px; line-height: 1.08; margin: 0; }
    h1 em { font-style: italic; color: var(--rm-terracotta); }
    .lead { margin: 0; font-size: 17px; line-height: 1.5; color: var(--rm-hazel); font-weight: 600; }
    .cta { display: flex; flex-direction: column; gap: 10px; margin-top: 4px; }
    .cta .rm-btn, .final .rm-btn { width: 100%; text-decoration: none; }

    .demo {
      margin-top: 10px; border-radius: var(--rm-radius-card); overflow: hidden; background: var(--rm-surface);
      box-shadow: var(--rm-shadow-card); transform: rotate(-2deg);
    }
    .demo__photo {
      position: relative; height: 150px;
      background:
        radial-gradient(circle at 75% 30%, #F6E7D6 0 18%, transparent 19%),
        linear-gradient(160deg, #E8B4A4 0%, #B5502F 70%, #8C3A20 100%);
    }
    .demo__badge {
      position: absolute; left: 12px; bottom: 12px; padding: 5px 11px; border-radius: 999px;
      background: var(--rm-sage); color: #FFFDF9; font-size: 13px; font-weight: 800;
    }
    .demo__body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 4px; }
    .demo__body strong { font-family: 'Fraunces', serif; font-size: 19px; }
    .demo__body span { color: var(--rm-hazel); font-size: 14px; font-weight: 600; }
    .demo__body ul { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
    .demo__body li { font-size: 14px; font-weight: 700; color: #3F5634; }
    .demo__body li::before { content: '✓  '; color: var(--rm-sage); }

    .block h2, .final h2 { font-size: 26px; margin: 0 0 12px; }
    .steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
    .steps li { display: flex; gap: 14px; align-items: flex-start; }
    .num {
      flex-shrink: 0; width: 34px; height: 34px; border-radius: 50%; background: var(--rm-terracotta); color: #FFFDF9;
      display: flex; align-items: center; justify-content: center; font-weight: 800;
    }
    .steps strong { font-size: 17px; }
    .steps p { margin: 2px 0 0; color: var(--rm-hazel); font-size: 15px; line-height: 1.45; }

    .two { display: grid; gap: 12px; }
    .side { padding: 18px; border-radius: 20px; background: var(--rm-sand); }
    .side--sage { background: #E3EBDC; }
    .side h3 { margin: 0 0 6px; font-size: 19px; }
    .side p { margin: 0; font-size: 15px; line-height: 1.45; }

    .trust ul { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 8px; font-size: 15px; line-height: 1.45; }

    .final { text-align: center; padding: 22px 18px; border-radius: var(--rm-radius-card); background: var(--rm-surface); box-shadow: var(--rm-shadow-card); }

    .foot { display: flex; justify-content: space-between; font-size: 14px; color: var(--rm-hazel); font-weight: 600; }
    .foot a { color: var(--rm-hazel); font-weight: 800; }

    @media (min-width: 520px) {
      .cta { flex-direction: row; }
      .two { grid-template-columns: 1fr 1fr; }
    }
  `,
})
export class Landing {}
