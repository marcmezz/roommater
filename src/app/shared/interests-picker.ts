import { Component, computed, input, model, signal } from '@angular/core';

export const INTEREST_OPTIONS = [
  'Cucina', 'Sport', 'Serie TV', 'Musica', 'Viaggi', 'Lettura', 'Videogiochi', 'Cinema',
  'Arte', 'Escursioni', 'Palestra', 'Feste', 'Giochi da tavolo', 'Fotografia', 'Yoga', 'Tennis',
];

/** Scelta degli interessi: quelli proposti più quelli personalizzati */
@Component({
  selector: 'app-interests-picker',
  template: `
    <div class="chips">
      @for (interest of options; track interest) {
        <button type="button" class="chip" [class.chip--active]="isSelected(interest)" [attr.aria-pressed]="isSelected(interest)" (click)="toggle(interest)">
          {{ interest }}
        </button>
      }
      @for (interest of custom(); track interest) {
        <button type="button" class="chip chip--active" aria-pressed="true" [attr.aria-label]="'Rimuovi ' + interest" (click)="toggle(interest)">
          {{ interest }} ✕
        </button>
      }
    </div>
    <div class="add">
      <label class="visually-hidden" [for]="inputId">Aggiungi un interesse</label>
      <input
        [id]="inputId"
        type="text"
        maxlength="30"
        placeholder="Altro? Es. tip tap"
        [value]="draft()"
        (input)="draft.set($any($event.target).value)"
        (keydown.enter)="$event.preventDefault(); add()"
      />
      <button type="button" class="rm-btn rm-btn--ghost add__btn" (click)="add()" [disabled]="!draft().trim() || value().length >= max()">Aggiungi</button>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; }
    .add { display: flex; gap: 8px; }
    .add input {
      flex: 1; min-width: 0; height: 48px; padding: 0 16px;
      border-radius: var(--rm-radius-field); border: 1.5px solid var(--rm-border);
      background: var(--picker-field-bg, var(--rm-surface));
      font: inherit; font-weight: 600; font-size: 16px; color: var(--rm-cocoa); outline: none;
    }
    .add input:focus { border-color: var(--rm-terracotta); }
    .add__btn { height: 48px; padding: 0 18px; }
  `,
})
export class InterestsPicker {
  readonly value = model<string[]>([]);
  readonly max = input(8);

  readonly options = INTEREST_OPTIONS;
  readonly inputId = `interest-${Math.random().toString(36).slice(2, 8)}`;
  readonly draft = signal('');
  readonly custom = computed(() => this.value().filter((i) => !INTEREST_OPTIONS.includes(i)));

  isSelected(interest: string): boolean {
    return this.value().includes(interest);
  }

  toggle(interest: string) {
    this.value.update((list) => {
      if (list.includes(interest)) return list.filter((i) => i !== interest);
      return list.length < this.max() ? [...list, interest] : list;
    });
  }

  add() {
    const raw = this.draft().trim();
    if (!raw) return;
    const formatted = raw.charAt(0).toUpperCase() + raw.slice(1);
    const exists = this.value().some((i) => i.toLowerCase() === formatted.toLowerCase());
    if (!exists && this.value().length < this.max()) {
      this.value.update((list) => [...list, formatted]);
    }
    this.draft.set('');
  }
}
