// After a choice question is answered: the feedback sheet slides up over the bottom of the screen. On a
// small phone it covers the lower choices and the meanings now shown under them, with nothing to say
// they are there; this brings the right choice and the picked one into view above the sheet.

/** px kept between the choices and the top bar / the sheet */
const GAP = 12;

/**
 * Scrolls the page so the right choice and the picked one (`.ss-choice.ok` / `.bad` in `stage`) sit
 * between the session's sticky top bar and `sheet`. When both do not fit, the right one does (the sheet
 * names it, but its meaning is only under the choice); a right choice taller than the room shows its end
 * with the meaning, and one without a meaning line shows from its top. Smooth unless the learner prefers
 * reduced motion.
 */
export function revealChoices(stage: HTMLElement | null, sheet: HTMLElement | null): void {
  if (!stage || !sheet) return;
  const box = (els: Element[]) => {
    const rs = els.map((e) => e.getBoundingClientRect());
    return { top: Math.min(...rs.map((r) => r.top)), bottom: Math.max(...rs.map((r) => r.bottom)) };
  };
  const right = Array.from(stage.querySelectorAll('.ss-choice.ok'));
  const marks = Array.from(stage.querySelectorAll('.ss-choice.ok, .ss-choice.bad'));
  if (!marks.length) return;
  const bar = stage.closest('.session')?.querySelector('.ss-top');
  const ceiling = (bar?.getBoundingClientRect().bottom ?? 0) + GAP;
  const floor = sheet.getBoundingClientRect().top - GAP;
  const room = floor - ceiling;
  if (room <= 0) return; // the sheet leaves no room (or there is no layout): scrolling cannot help
  let want = box(marks);
  if (want.bottom - want.top > room && right.length) want = box(right);
  const tall = want.bottom - want.top > room;
  const noted = right.length === 1 && right[0].querySelector('.ss-choice-note');
  // fits: the least move that brings it between the two; too tall: its meaning line just above the sheet,
  // or (no meaning line) its top just under the bar
  const dy = tall ? (noted ? want.bottom - floor : want.top - ceiling) : want.bottom > floor ? want.bottom - floor : want.top < ceiling ? want.top - ceiling : 0;
  if (Math.abs(dy) < 1) return;
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollBy({ top: dy, behavior: reduce ? 'auto' : 'smooth' });
}
