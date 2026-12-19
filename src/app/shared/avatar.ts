import { Component, computed, input } from '@angular/core';

const COLORS = ['#E9B98F', '#B9C9A6', '#E8C4A6', '#D9B8C4', '#C9C1A6', '#F2C59B'];

/** Colore caldo e sempre uguale per lo stesso nome */
export function avatarColor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
}

/** Foto profilo rotonda, oppure l'iniziale su sfondo colorato */
@Component({
  selector: 'app-avatar',
  template: `
    @if (url()) {
      <img [src]="url()" [alt]="decorative() ? '' : 'Foto di ' + name()" [style.width.px]="size()" [style.height.px]="size()" />
    } @else {
      <span
        [attr.aria-hidden]="decorative() ? 'true' : null"
        [attr.aria-label]="decorative() ? null : name()"
        [attr.role]="decorative() ? null : 'img'"
        [style.width.px]="size()"
        [style.height.px]="size()"
        [style.font-size.px]="size() * 0.42"
        [style.background]="color()"
        >{{ initial() }}</span
      >
    }
  `,
  styles: `
    // Il bordo e il ritaglio stanno sul contenitore, non sulla foto: Safari,
    // con bordo + angoli tondi + object-fit sulla stessa <img>, la disegna storta
    :host {
      display: inline-flex;
      flex-shrink: 0;
      border-radius: 50%;
      border: var(--avatar-border, none);
      overflow: hidden;
      isolation: isolate;
    }
    img, span {
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      object-fit: cover;
      font-weight: 800;
      color: var(--rm-cocoa);
    }
    img {
      display: block;
    }
  `,
})
export class Avatar {
  readonly name = input.required<string>();
  readonly url = input<string | null>(null);
  readonly size = input(36);
  /** true quando il nome è già scritto accanto */
  readonly decorative = input(true);

  readonly initial = computed(() => this.name().charAt(0).toUpperCase());
  readonly color = computed(() => avatarColor(this.name()));
}
