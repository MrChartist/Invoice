/** Ref for the picked button of a switch that scrolls sideways on a phone: slides it to the middle, never moves the page. */
export function keepInView(el: HTMLElement | null): void {
  const box = el?.parentElement;
  if (!el || !box || box.scrollWidth <= box.clientWidth) return;
  const a = el.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  box.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
}
