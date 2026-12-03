import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';
import { t } from '../../i18n';
import { Menu, type MenuItem } from './Menu';
import { MAX_PRIMARY, fitSlots } from './tab-fit';
import tabs from '../../styles/tabs.module.css';
import styles from './TabStrip.module.css';

/** One tab of a page (UX-L3). `label` is plain text: the More menu and the phone sheet show it too. */
export interface TabStripItem<T extends string = string> {
  id: T;
  label: string;
  /** A small number after the label (rows in the section). */
  count?: number;
  /** The More menu's heading this tab sits under (`groups`). */
  group?: string;
  /** data-* hooks on the tab button and its menu row. */
  attrs?: Record<`data-${string}`, string | boolean | undefined>;
}

/** A primary slot that stands for a group of tabs (GST: "GSTR-1" = B2B … E-commerce); picking it opens its first tab. */
export interface TabStripGroupSlot<T extends string = string> {
  group: string;
  label: string;
  tabs: readonly T[];
}

export type TabStripSlot<T extends string = string> = T | TabStripGroupSlot<T>;

export interface TabStripProps<T extends string> {
  /** Accessible name of the strip. */
  label: string;
  /** Every listed tab, in order (pack tabs already filtered). */
  items: readonly TabStripItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** At most five primary slots (default: the first five items); the rest go under "More". */
  primary?: readonly TabStripSlot<T>[];
  /** Headings of the More menu (each item's `group`). */
  groups?: readonly { id: string; label: string }[];
  /** Ids: `${idPrefix}-tab-${id}`; the tab controls `panelId` or `${idPrefix}-panel-${id}`. */
  idPrefix?: string;
  panelId?: string;
  /** The page stands the strip up as a side list on a wide frame (page.module.css `.sideNav`). */
  side?: boolean;
  className?: string;
}

const isGroup = <T extends string>(s: TabStripSlot<T>): s is TabStripGroupSlot<T> => typeof s !== 'string';
const slotKey = <T extends string>(s: TabStripSlot<T>) => (isGroup(s) ? `g:${s.group}` : s);
const covers = <T extends string>(s: TabStripSlot<T>, id: T) => (isGroup(s) ? s.tabs.includes(id) : s === id);

/**
 * The shared tab strip (UX-L3): the underline strip of `tabs.module.css` with at most five primary tabs and a "More"
 * menu holding the rest (`Menu`: a popover from 600px, an action sheet on phones, on the modal stack so Escape closes
 * only it). The same ids and `?tab=` links as before: a tab picked from More (or opened by a link) shows its name in
 * the strip. Narrow rows move trailing primary tabs into More too (measured; never the open one). Arrow keys, Home and
 * End move between the shown tabs (automatic activation, as before); a group slot shows its tabs as a second row.
 */
export function TabStrip<T extends string>({ label, items, value, onChange, primary, groups, idPrefix, panelId, side, className }: TabStripProps<T>) {
  const listed = new Set(items.map((i) => i.id));
  const byId = new Map(items.map((i) => [i.id, i]));
  const slots = (primary ?? items.map((i) => i.id))
    .map((s) => (isGroup(s) ? { ...s, tabs: s.tabs.filter((x) => listed.has(x)) } : s))
    .filter((s) => (isGroup(s) ? s.tabs.length > 0 : listed.has(s)))
    .slice(0, MAX_PRIMARY);
  const currentSlot = slots.findIndex((s) => covers(s, value));
  const labelOf = (s: TabStripSlot<T>) => (isGroup(s) ? s.label : byId.get(s)?.label ?? s);

  const rowRef = useRef<HTMLDivElement>(null);
  const widths = useRef(new Map<string, number>());
  const [fit, setFit] = useState(slots.length);
  const wKey = (s: TabStripSlot<T>) => `${slotKey(s)}=${labelOf(s)}`;
  const sig = `${slots.map(wKey).join('|')}#${items.map((i) => i.id).join(',')}#${value}`;

  // Shown slots: the first `fit`, then the open tab's slot (or the open tab itself when it lives in More).
  const n = Math.min(fit, slots.length);
  const shown: TabStripSlot<T>[] = slots.slice(0, n);
  if (currentSlot >= n) shown.push(slots[currentSlot]);
  else if (currentSlot < 0 && listed.has(value)) shown.push(value);
  const shownIds = new Set(shown.filter((s): s is T => !isGroup(s)));
  const moreItems = items.filter((i) => !shownIds.has(i.id));
  const moreLeftFor = (k: number) => {
    const ids = new Set(slots.slice(0, k).filter((s): s is T => !isGroup(s)));
    if (currentSlot >= k && !isGroup(slots[currentSlot])) ids.add(slots[currentSlot] as T);
    if (currentSlot < 0) ids.add(value);
    return items.some((i) => !ids.has(i.id));
  };

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = () => {
      const list = row.querySelector<HTMLElement>('[role="tablist"]');
      for (const el of row.querySelectorAll<HTMLElement>('[data-w]')) widths.current.set(el.dataset.w!, el.offsetWidth);
      // Stood up as a side list (page.module.css `.sideNav`): everything primary shows.
      if (!list || getComputedStyle(list).flexDirection === 'column') return setFit(slots.length);
      const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
      const est = (s: TabStripSlot<T>) => widths.current.get(wKey(s)) ?? labelOf(s).length * 8 + 16;
      const more = row.querySelector<HTMLElement>('[data-tab-more]')?.offsetWidth || 80;
      const w = slots.map(est);
      const extra = currentSlot < 0 && listed.has(value) ? est(value) : 0;
      const avail = row.clientWidth - (extra ? extra + gap : 0);
      setFit(fitSlots(w, currentSlot, more, avail, gap, moreLeftFor));
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(row);
    return () => ro.disconnect();
    // `sig` names every slot, its label and the open tab: a new language or a new open tab measures again.
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const tabId = (id: string) => (idPrefix ? `${idPrefix}-tab-${id}` : undefined);
  const controls = (id: string) => panelId ?? (idPrefix ? `${idPrefix}-panel-${id}` : undefined);
  const target = (s: TabStripSlot<T>): T => (isGroup(s) ? (s.tabs.includes(value) ? value : s.tabs[0]) : s);

  const onKey = (e: KeyboardEvent<HTMLElement>, list: readonly TabStripSlot<T>[], i: number) => {
    const k = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: list.length - 1 }[e.key];
    if (k === undefined) return;
    e.preventDefault();
    const next = list[(k + list.length) % list.length];
    onChange(target(next));
    const box = e.currentTarget.parentElement;
    requestAnimationFrame(() => box?.querySelector<HTMLElement>(`[data-slot="${slotKey(next)}"]`)?.focus());
  };

  const tab = (s: TabStripSlot<T>, i: number, list: readonly TabStripSlot<T>[], sub = false) => {
    const selected = covers(s, value);
    const item = isGroup(s) ? undefined : byId.get(s);
    return (
      <button
        key={slotKey(s)}
        type="button"
        role="tab"
        id={isGroup(s) ? undefined : tabId(s)}
        aria-selected={selected}
        aria-controls={isGroup(s) ? undefined : controls(s)}
        tabIndex={selected ? 0 : -1}
        className={sub ? undefined : tabs.tabItem}
        data-slot={slotKey(s)}
        data-w={sub ? undefined : wKey(s)}
        onClick={() => onChange(target(s))}
        onKeyDown={(e) => onKey(e, list, i)}
        {...item?.attrs}
      >
        {labelOf(s)}
        {item?.count ? <span className={styles.count}>{item.count}</span> : null}
      </button>
    );
  };

  const groupLabel = new Map(groups?.map((g) => [g.id, g.label]));
  const menuItems: MenuItem[] = moreItems.map((i, k) => {
    const heading = i.group && i.group !== moreItems[k - 1]?.group ? groupLabel.get(i.group) ?? i.group : undefined;
    return {
      label: i.label,
      hint: i.count ? String(i.count) : undefined,
      heading,
      checked: i.id === value,
      onSelect: () => onChange(i.id),
      attrs: { ...i.attrs, 'data-tab-more-item': i.id },
    };
  });

  const active = slots[currentSlot];
  const subTabs = active && isGroup(active) ? active.tabs : null;

  return (
    <div className={cn(styles.strip, side && styles.side, 'no-print', className)} data-tabstrip>
      <div ref={rowRef} className={cn(tabs.tabStrip, styles.row)}>
        <div role="tablist" aria-label={label} className={styles.list}>
          {shown.map((s, i) => tab(s, i, shown))}
        </div>
        {menuItems.length > 0 && (
          <span data-tab-more>
            <Menu
              label={`${label}: ${t('shell.tabMore')}`}
              align="end"
              items={menuItems}
              triggerClassName={tabs.tabItem}
              trigger={<>{t('shell.tabMore')} <ChevronDown size={16} aria-hidden="true" /></>}
            />
          </span>
        )}
      </div>
      {subTabs && subTabs.length > 1 && (
        <div className={styles.subRow}>
          <div className="seg sm" role="tablist" aria-label={labelOf(active)}>
            {subTabs.map((id, i) => tab(id, i, subTabs, true))}
          </div>
        </div>
      )}
    </div>
  );
}
