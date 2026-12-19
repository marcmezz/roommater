import { Location } from '@angular/common';
import { Component, inject } from '@angular/core';

// ✏️ Da completare con i tuoi dati prima di aprire l'app al pubblico
const TITOLARE = '[Nome e Cognome]';
const EMAIL = '[email di contatto]';
const AGGIORNATA = '19 dicembre 2026';

@Component({
  selector: 'app-privacy',
  template: `
    <main class="page">
      <button type="button" class="back" (click)="back()" aria-label="Torna indietro">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>

      <h1>Informativa privacy</h1>
      <p class="muted">Aggiornata il {{ aggiornata }}</p>

      <p>
        Roommater ti aiuta a trovare casa e coinquilini a Torino. Per farlo usa alcuni tuoi dati: qui ti spieghiamo quali,
        perché e cosa puoi fare, in parole semplici (come chiede il Regolamento europeo 2016/679, il "GDPR").
      </p>

      <h2>Chi tratta i tuoi dati</h2>
      <p>Il titolare del trattamento è {{ titolare }}. Per qualsiasi domanda scrivi a <strong>{{ email }}</strong>.</p>

      <h2>Quali dati usiamo</h2>
      <ul>
        <li><strong>Account:</strong> email e password (la password è conservata cifrata, nemmeno noi possiamo leggerla).</li>
        <li><strong>Profilo:</strong> nome, data di nascita, cosa fai, descrizione, foto, interessi, abitudini di casa, budget, quartieri e data in cui vorresti entrare.</li>
        <li><strong>Casa</strong> (se offri una stanza): titolo, descrizione, zona, affitto, foto, regole e chi ci vive. Non chiediamo mai l'indirizzo esatto.</li>
        <li><strong>Attività:</strong> i "Busso!" e gli scarti, i match e i messaggi in chat.</li>
        <li><strong>Dati tecnici:</strong> se attivi le notifiche, un identificativo del tuo dispositivo per inviartele; registri tecnici di accesso necessari al funzionamento e alla sicurezza.</li>
      </ul>

      <h2>Perché li usiamo</h2>
      <ul>
        <li><strong>Per farti usare Roommater</strong> (mostrarti case o candidati, creare i match, far funzionare la chat): è necessario per fornirti il servizio che hai chiesto registrandoti.</li>
        <li><strong>Per la sicurezza della community</strong> (gestire segnalazioni e blocchi, prevenire abusi): è nostro legittimo interesse, e anche il tuo.</li>
        <li><strong>Per le notifiche</strong>: solo se le attivi, e puoi disattivarle quando vuoi dal Profilo o dalle impostazioni del telefono.</li>
      </ul>
      <p>Non vendiamo i tuoi dati, non li usiamo per pubblicità e non facciamo profilazione commerciale.</p>

      <h2>Chi può vederli</h2>
      <ul>
        <li><strong>Gli altri utenti registrati</strong> vedono il tuo profilo pubblico (nome, età, foto, descrizione, interessi, abitudini) o l'annuncio della tua casa. Email e data di nascita esatta non sono mostrate.</li>
        <li><strong>I messaggi</strong> li vedono solo le persone della chat (tu, il cercatore o i coinquilini della casa).</li>
        <li><strong>Se qualcuno ti segnala</strong>, noi leggiamo la segnalazione insieme agli ultimi messaggi della chat, per capire cosa è successo.</li>
        <li><strong>I fornitori</strong> che ci aiutano a far funzionare l'app, solo per questo scopo: Supabase (database, accesso e archivio delle foto), Vercel (pubblicazione del sito) e i servizi di notifica del tuo browser o telefono (es. Google, Apple, Mozilla). Alcuni di loro possono trattare dati fuori dall'Unione Europea: in quel caso il trasferimento è protetto da garanzie previste dal GDPR, come le clausole contrattuali standard della Commissione europea.</li>
      </ul>

      <h2>Per quanto tempo</h2>
      <p>
        Finché il tuo account esiste. Se lo elimini (Profilo → Elimina l'account) cancelliamo subito profilo, foto, match e messaggi.
        Le case che condividi con altri restano ai coinquilini. Le segnalazioni che ti riguardano, con la copia dei messaggi,
        le conserviamo al massimo 12 mesi per motivi di sicurezza. Le copie di backup tecniche spariscono entro pochi giorni.
      </p>

      <h2>I tuoi diritti</h2>
      <p>
        Puoi chiederci in ogni momento di vedere i tuoi dati, correggerli, cancellarli, averne una copia, limitarne l'uso o opporti
        a un trattamento: scrivi a <strong>{{ email }}</strong>. Molte cose le puoi fare da solo nel Profilo. Se pensi che i tuoi dati
        non siano trattati correttamente puoi fare reclamo al Garante per la protezione dei dati personali (garanteprivacy.it).
      </p>

      <h2>Età minima</h2>
      <p>Roommater è riservato a chi ha almeno 18 anni.</p>

      <h2>Cookie e memoria del browser</h2>
      <p>
        Non usiamo cookie pubblicitari né di profilazione. Il browser conserva solo quello che serve a far funzionare l'app,
        come la sessione per restare connesso e piccole preferenze (per esempio se hai chiuso l'invito a installare l'app).
      </p>

      <h2>Modifiche</h2>
      <p>Se cambiamo questa informativa aggiorniamo la data qui in alto e, per i cambiamenti importanti, ti avvisiamo nell'app.</p>
    </main>
  `,
  styles: `
    .page { max-width: 640px; margin: 0 auto; padding: 20px 20px 48px; line-height: 1.55; }
    .back {
      width: 44px; height: 44px; border-radius: 14px; border: 1.5px solid var(--rm-border);
      background: var(--rm-surface); color: var(--rm-cocoa); display: flex; align-items: center; justify-content: center; cursor: pointer;
    }
    h1 { font-size: 30px; margin: 18px 0 4px; }
    h2 { font-size: 20px; margin: 26px 0 6px; }
    p, li { font-size: 15px; }
    ul { padding-left: 20px; display: flex; flex-direction: column; gap: 6px; }
    .muted { margin-top: 0; }
  `,
})
export class Privacy {
  private location = inject(Location);
  readonly titolare = TITOLARE;
  readonly email = EMAIL;
  readonly aggiornata = AGGIORNATA;

  back() {
    // Aperta da un link diretto non c'è un "indietro": torniamo alla home
    if (history.length > 1) this.location.back();
    else window.location.href = '/';
  }
}
