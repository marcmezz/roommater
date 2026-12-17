import { Component, input, model } from '@angular/core';
import { Zone } from '../core/profile';

/** Scelta multipla dei quartieri (nessuno = tutta la città) */
@Component({
  selector: 'app-zones-picker',
  template: `
    <div class="chips">
      @for (zone of zones(); track zone.id) {
        <button type="button" class="chip" [class.chip--active]="isSelected(zone.id)" [attr.aria-pressed]="isSelected(zone.id)" (click)="toggle(zone.id)">
          {{ zone.name }}
        </button>
      }
    </div>
  `,
})
export class ZonesPicker {
  readonly zones = input<Zone[]>([]);
  readonly value = model<number[]>([]);

  isSelected(id: number): boolean {
    return this.value().includes(id);
  }

  toggle(id: number) {
    this.value.update((list) => (list.includes(id) ? list.filter((z) => z !== id) : [...list, id]));
  }
}
