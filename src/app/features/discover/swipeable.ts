import { Directive, ElementRef, inject, input, output } from '@angular/core';
import { SwipeDirection } from '../../core/feed';

const THRESHOLD = 110; // px oltre i quali lo swipe è deciso
const FLY_MS = 280;

/**
 * Rende trascinabile una card: a destra "Busso!", a sinistra "Passo".
 * Durante il trascinamento imposta la variabile CSS --swipe (da -1 a 1),
 * che la card usa per mostrare i timbri BUSSO / PASSO.
 */
@Directive({
  selector: '[appSwipeable]',
  exportAs: 'appSwipeable',
  host: {
    '(pointerdown)': 'onDown($event)',
    '(pointermove)': 'onMove($event)',
    '(pointerup)': 'onUp()',
    '(pointercancel)': 'onUp()',
    '(click)': 'onClick($event)',
    style: 'touch-action: pan-y; user-select: none;',
  },
})
export class Swipeable {
  readonly swiped = output<SwipeDirection>();
  /** Spento (es. mentre sono aperte le info): la card non si trascina */
  readonly swipeDisabled = input(false);

  private el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private startX = 0;
  private startY = 0;
  private dx = 0;
  private dy = 0;
  private dragging = false;
  private moved = false;
  private flying = false;

  private get reducedMotion(): boolean {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  onDown(event: PointerEvent) {
    if (this.flying || event.button !== 0 || this.swipeDisabled()) return;
    // Col mouse sulla barra di scorrimento si vuole scorrere, non fare swipe
    if (event.pointerType === 'mouse' && this.onScrollbar(event)) return;
    this.dragging = true;
    this.moved = false;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.dx = this.dy = 0;
    this.el.style.transition = 'none';
  }

  onMove(event: PointerEvent) {
    if (!this.dragging) return;
    this.dx = event.clientX - this.startX;
    this.dy = event.clientY - this.startY;
    if (!this.moved && Math.abs(this.dx) > 6) {
      this.moved = true;
      this.el.setPointerCapture(event.pointerId);
    }
    if (this.moved) this.apply(this.dx, this.dy * 0.15);
  }

  onUp() {
    if (!this.dragging) return;
    this.dragging = false;
    if (!this.moved) return;

    if (Math.abs(this.dx) > THRESHOLD) {
      this.fling(this.dx > 0 ? 'like' : 'pass');
    } else {
      this.el.style.transition = 'transform 0.25s ease';
      this.apply(0, 0);
    }
  }

  /** Dopo un trascinamento il browser genera un click: lo blocchiamo */
  onClick(event: MouseEvent) {
    if (this.moved) {
      event.stopPropagation();
      event.preventDefault();
      this.moved = false;
    }
  }

  /** Fa volare via la card (usato anche dai pulsanti Passo / Busso!) */
  fling(direction: SwipeDirection) {
    if (this.flying) return;
    this.flying = true;

    if (this.reducedMotion) {
      this.swiped.emit(direction);
      return;
    }

    const sign = direction === 'like' ? 1 : -1;
    this.el.style.transition = `transform ${FLY_MS}ms ease-in`;
    this.apply(sign * (window.innerWidth + 200), this.dy * 0.15);
    setTimeout(() => this.swiped.emit(direction), FLY_MS);
  }

  /**
   * Il puntatore è sulla barra di scorrimento di una zona che scorre dentro
   * la card? Su Mac le barre sono "a scomparsa" e non occupano spazio,
   * quindi usiamo una fascia fissa lungo il bordo destro.
   */
  private onScrollbar(event: PointerEvent): boolean {
    const EDGE = 16;
    let node = event.target as HTMLElement | null;
    while (node && node !== this.el.parentElement) {
      const style = getComputedStyle(node);
      const scrolls = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight;
      if (scrolls && event.clientX >= node.getBoundingClientRect().right - EDGE) return true;
      node = node.parentElement;
    }
    return false;
  }

  private apply(x: number, y: number) {
    const rotate = this.reducedMotion ? 0 : x / 18;
    this.el.style.transform = `translate(${x}px, ${y}px) rotate(${rotate}deg)`;
    this.el.style.setProperty('--swipe', String(Math.max(-1, Math.min(1, x / THRESHOLD))));
  }
}
