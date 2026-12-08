'use client';

// Desvio da Ajuda (ver `dodgeOffset` em floating-safe-area.ts): mede, a cada
// rolagem, resize ou mudança no DOM, se o botão cruza algum controle visível e
// sobe o flutuante só o necessário.
//
// O desvio entra por `translateY`, sem transição, e não pelo `bottom`: assim o
// retângulo medido já está no lugar final e "onde o botão estaria sem desvio" é
// a medida atual mais o desvio aplicado. O `bottom` continua sendo só das barras
// de rodapé (--floating-bottom-offset), com a transição de sempre.

import { useEffect, type RefObject } from 'react';

import { DODGE_MAX_FRACTION, dodgeOffset, type Box } from './floating-safe-area';

const CONTROLS = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  '[role="switch"]',
  '[role="tab"]',
  '[role="button"]',
  '[role="checkbox"]',
  '[role="link"]',
].join(',');

export function useFloatingDodge(
  rootRef: RefObject<HTMLElement | null>,
  triggerRef: RefObject<HTMLElement | null>,
  /** Painel aberto: o botão para de se mexer debaixo do dedo. */
  frozen: boolean,
) {
  useEffect(() => {
    if (frozen) return;
    let frame = 0;
    let dodge = 0;

    const apply = (next: number) => {
      if (next === dodge) return;
      dodge = next;
      const root = rootRef.current;
      if (root) root.style.transform = next ? `translateY(-${next}px)` : '';
    };

    const measure = () => {
      frame = 0;
      const root = rootRef.current;
      const trigger = triggerRef.current;
      if (!root || !trigger) return;
      const r = trigger.getBoundingClientRect();
      const base: Box = { top: r.top + dodge, bottom: r.bottom + dodge, left: r.left, right: r.right };
      const max = window.innerHeight * DODGE_MAX_FRACTION;
      const obstacles: Box[] = [];
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(CONTROLS))) {
        if (root.contains(el)) continue;
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        // Só o que está na faixa por onde o botão pode andar.
        if (b.right <= base.left || b.left >= base.right) continue;
        if (b.top >= base.bottom || b.bottom <= base.top - max) continue;
        if (getComputedStyle(el).visibility === 'hidden') continue;
        obstacles.push({ top: b.top, bottom: b.bottom, left: b.left, right: b.right });
      }
      apply(dodgeOffset(base, obstacles, max));
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    schedule();
    // Captura: o portal rola dentro de <main>, não na janela.
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    const root = rootRef.current;
    root?.addEventListener('transitionend', schedule);
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      root?.removeEventListener('transitionend', schedule);
      observer.disconnect();
    };
  }, [rootRef, triggerRef, frozen]);
}
