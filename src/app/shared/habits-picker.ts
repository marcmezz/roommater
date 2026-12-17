import { Component, model } from '@angular/core';
import { Habits } from '../core/profile';

/** Le abitudini in casa: ordine, orari, ospiti, fumo, animali */
@Component({
  selector: 'app-habits-picker',
  template: `
    <fieldset class="choice">
      <legend>Ordine e pulizia</legend>
      <div class="segmented segmented--five">
        @for (option of puliziaOptions; track option.value) {
          <button type="button" [class.active]="value().pulizia === option.value" [attr.aria-pressed]="value().pulizia === option.value" (click)="set('pulizia', option.value)">{{ option.label }}</button>
        }
      </div>
    </fieldset>

    <fieldset class="choice">
      <legend>I tuoi orari</legend>
      <div class="segmented">
        @for (option of orariOptions; track option.value) {
          <button type="button" [class.active]="value().orari === option.value" [attr.aria-pressed]="value().orari === option.value" (click)="set('orari', option.value)">{{ option.label }}</button>
        }
      </div>
    </fieldset>

    <fieldset class="choice">
      <legend>Ospiti in casa</legend>
      <div class="segmented">
        @for (option of ospitiOptions; track option.value) {
          <button type="button" [class.active]="value().ospiti === option.value" [attr.aria-pressed]="value().ospiti === option.value" (click)="set('ospiti', option.value)">{{ option.label }}</button>
        }
      </div>
    </fieldset>

    <div class="choice-row">
      <fieldset class="choice">
        <legend>Fumi?</legend>
        <div class="segmented">
          @for (option of yesNoOptions; track option.label) {
            <button type="button" [class.active]="value().fumo === option.value" [attr.aria-pressed]="value().fumo === option.value" (click)="set('fumo', option.value)">{{ option.label }}</button>
          }
        </div>
      </fieldset>
      <fieldset class="choice">
        <legend>Hai animali?</legend>
        <div class="segmented">
          @for (option of yesNoOptions; track option.label) {
            <button type="button" [class.active]="value().animali === option.value" [attr.aria-pressed]="value().animali === option.value" (click)="set('animali', option.value)">{{ option.label }}</button>
          }
        </div>
      </fieldset>
    </div>
  `,
  styles: `:host { display: flex; flex-direction: column; gap: 16px; }`,
})
export class HabitsPicker {
  readonly value = model<Habits>({
    pulizia: 3,
    orari: 'flessibile',
    fumo: false,
    animali: false,
    ospiti: 'a volte',
  });

  readonly puliziaOptions = [
    { value: 1, label: 'Zen' },
    { value: 2, label: 'Easy' },
    { value: 3, label: 'Medio' },
    { value: 4, label: 'Preciso' },
    { value: 5, label: 'Maniaco' },
  ] as const;
  readonly orariOptions = [
    { value: 'mattiniero', label: 'Mattiniero' },
    { value: 'flessibile', label: 'Flessibile' },
    { value: 'notturno', label: 'Nottambulo' },
  ] as const;
  readonly ospitiOptions = [
    { value: 'raramente', label: 'Raramente' },
    { value: 'a volte', label: 'A volte' },
    { value: 'spesso', label: 'Spesso' },
  ] as const;
  readonly yesNoOptions = [
    { value: false, label: 'No' },
    { value: true, label: 'Sì' },
  ] as const;

  set<K extends keyof Habits>(key: K, value: Habits[K]) {
    this.value.update((h) => ({ ...h, [key]: value }));
  }
}
