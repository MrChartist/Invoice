/**
 * Page breaks between rows for the image-based PDF / bill-image export (LOOP paper walk). The paper is drawn as one
 * tall image and cut into pages; a cut at a fixed page height went straight through an item row of a long bill
 * (half a row on each page). Here the cut moves up to the top of the row (or any block the stylesheet marks
 * `break-inside: avoid`) it would split, the way the browser's own print already breaks.
 *
 * Pure above "Browser"; loaded only with the export code (never first paint).
 */

/** [top, bottom] of a block that must not be cut, in CSS px from the top of the paper. */
export type KeepRange = readonly [number, number];

/**
 * Page windows `{ top, height }` (CSS px) for a paper `total` px tall on pages `pageH` px tall. A cut that would land
 * inside a keep range shorter than a page moves up to that range's top, unless that leaves the page less than
 * `minFill` full (a block that tall is cut where it falls). Every window is at most `pageH`; together they cover
 * the paper with no gap or overlap.
 */
export function breakSlices(total: number, pageH: number, keep: readonly KeepRange[] = [], minFill = 0.5): { top: number; height: number; offset?: number }[] {
  const end = Math.max(1, Math.ceil(total));
  if (!(pageH > 0)) return [{ top: 0, height: end }];
  const ranges = keep.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a && b - a <= pageH);
  const slices: { top: number; height: number }[] = [];
  for (let top = 0; top < end;) {
    // A sliver of 2 px or less past a full page (sub-pixel rounding of the paper's height) is not a page of its own.
    if (slices.length && end - top <= 2) break;
    let cut = top + pageH;
    if (cut < end) {
      // Move above every block the cut splits; a move can land inside an outer block, so repeat until clear.
      for (let guard = 0; guard < 50; guard++) {
        const hit = ranges.filter(([a, b]) => a < cut - 0.5 && b > cut + 0.5 && a > top + 0.5);
        if (!hit.length) break;
        const next = Math.min(...hit.map(([a]) => a));
        if (next - top < pageH * minFill) break;
        cut = next;
      }
    }
    const height = Math.min(cut, end) - top;
    slices.push({ top, height });
    top += height;
  }
  return slices;
}

/* ── Browser ─────────────────────────────────────────────────── */

/** The rows and `break-inside: avoid` blocks inside `node`, relative to its top (CSS px, unscaled). */
export function keepRanges(node: HTMLElement): KeepRange[] {
  const box = node.getBoundingClientRect();
  const scale = node.offsetHeight && box.height ? box.height / node.offsetHeight : 1;
  const out: KeepRange[] = [];
  for (const el of node.querySelectorAll<HTMLElement>('*')) {
    const tag = el.tagName;
    if (tag !== 'TR') {
      const cs = getComputedStyle(el);
      if (cs.breakInside !== 'avoid' && cs.pageBreakInside !== 'avoid') continue;
    }
    const r = el.getBoundingClientRect();
    if (!r.height) continue;
    out.push([(r.top - box.top) / scale, (r.bottom - box.top) / scale]);
  }
  return out;
}
