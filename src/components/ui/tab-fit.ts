/** UX-L3: TabStrip's pure parts (tests/tab-strip.test.ts). */

/** The tab rule (docs/prd/ux-arrangement.md): five primary tabs, the rest under "More". */
export const MAX_PRIMARY = 5;

/**
 * Pure: which slots fit a row `avail` px wide. Slots go in order; the slot of the open tab always shows (as the last
 * visible one when it is further on, or as an extra slot when it lives in More); "More" takes its width only when
 * something is left for it. Returns how many leading slots show.
 */
export function fitSlots(widths: readonly number[], current: number, moreWidth: number, avail: number, gap: number, moreLeft: (n: number) => boolean): number {
  for (let n = widths.length; n > 0; n--) {
    let used = widths.slice(0, n).reduce((a, b) => a + b + gap, 0);
    if (current >= n) used += widths[current] + gap;
    if (moreLeft(n)) used += moreWidth + gap;
    if (used - gap <= avail) return n;
  }
  return 0;
}
