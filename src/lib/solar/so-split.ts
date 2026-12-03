/**
 * R22-A4 the 70:30 split of a solar power generating system supplied with installation (SOLAR_SPLIT_RULES at the
 * document date): goods deemed 70 % of the gross at the goods rate, installation the rest at 18 %. An inclusive price is
 * grossed down by the weighted rate (÷ 1.089 from 22 Sep 2025); goods = round2(gross × 70 %) and the service takes the
 * rest, so the two always sum to the gross (SO5). Before 2019 there is no deemed split: `{ ask: true }`. Other lines on
 * the bill join the contract gross unless marked "Separate supply" (`so.lines[id].part = 'outside'`, SO3); pure-agent
 * (Rule 33) lines never join. Pure. Working papers: verify with your CA (SO1, SO2, SO5).
 */
import { SOLAR_SPLIT_RULES, soAt } from '../solar-rules';
import type { InvoiceItem } from '../../types/invoice';
import type { SoLine, SoSplitSnap } from '../../types/solar-r22';

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface SoSplit { gross: number; goods: { value: number; rate: number }; service: { value: number; rate: number }; goods_pct: number; rule_from: string }

export function soSplit(amount: number, basis: 'inclusive' | 'exclusive', date: string): SoSplit | { ask: true; rule_from: string } | null {
  const rule = soAt(SOLAR_SPLIT_RULES, date);
  if (!rule) return null;
  const { goods_pct, goods_rate, svc_rate } = rule.value;
  if (goods_pct === null) return { ask: true, rule_from: rule.from };
  const p = goods_pct / 100;
  const gross = r2(basis === 'inclusive' ? amount / (1 + (p * goods_rate + (1 - p) * svc_rate) / 100) : amount);
  const goods = r2(gross * p);
  return { gross, goods: { value: goods, rate: goods_rate }, service: { value: r2(gross - goods), rate: svc_rate }, goods_pct, rule_from: rule.from };
}

export const isSplit = (s: ReturnType<typeof soSplit>): s is SoSplit => !!s && !('ask' in s);

/** The snapshot stamped on the document (an old bill keeps printing its own split). */
export const splitSnap = (s: SoSplit, basis: 'inclusive' | 'exclusive', kwp?: number): SoSplitSnap => ({
  gross: s.gross, goods_pct: s.goods_pct, goods_rate: s.goods.rate, svc_rate: s.service.rate, rule_from: s.rule_from, basis, ...(kwp ? { kwp } : {}),
});

// QA26 W3: a line's value after its own discount (the contract gross is what the customer pays before GST).
const lineValue = (it: Pick<InvoiceItem, 'quantity' | 'rate' | 'discount_percent'>) => r2((Number(it.quantity) || 0) * (Number(it.rate) || 0) * (1 - (Number(it.discount_percent) || 0) / 100));
const outside = (it: InvoiceItem, lines: Record<string, SoLine>) => lines[it.id]?.part === 'outside' || it.charge_head_id === 'rule33';

/** The contract gross of a bill's lines: every line except separate supplies and pure-agent lines (exclusive of GST). */
export function contractGross(items: readonly InvoiceItem[], lines: Record<string, SoLine> = {}): { gross: number; join: string[]; outside: string[] } {
  const join: string[] = [];
  const out: string[] = [];
  let gross = 0;
  for (const it of items) {
    if (outside(it, lines)) { out.push(it.id); continue; }
    if (!lineValue(it) && !it.name?.trim()) continue;
    join.push(it.id);
    gross += lineValue(it);
  }
  return { gross: r2(gross), join, outside: out };
}

export interface ContractOpts { kitName: string; kitHsn: string; sac: string; contract: string; kwp?: number; newId: () => string; kitId?: string }

/** The two contract lines (the kit at the goods share, installation at the service share) and their `so.lines`. */
export function contractLines(s: SoSplit, o: ContractOpts): { items: InvoiceItem[]; lines: Record<string, SoLine> } {
  const g = o.newId();
  const v = o.newId();
  const kw = o.kwp ? `, ${o.kwp.toLocaleString('en-IN', { maximumFractionDigits: 3 })} kWp` : '';
  const items: InvoiceItem[] = [
    { id: g, name: o.kitName || 'Solar power generating system', description: `Deemed goods ${s.goods_pct} % of the contract${kw}`, type: 'Goods', hsn: o.kitHsn, unit: 'NOS', quantity: 1, rate: s.goods.value, tax_rate: s.goods.rate, amount: s.goods.value },
    { id: v, name: 'Installation and commissioning', description: `Deemed service ${100 - s.goods_pct} % of the contract`, type: 'Service', hsn: o.sac, unit: 'NOS', quantity: 1, rate: s.service.value, tax_rate: s.service.rate, amount: s.service.value },
  ];
  return { items, lines: { [g]: { part: 'goods', contract: o.contract }, [v]: { part: 'service', contract: o.contract } } };
}

/**
 * Re-split: drops the old contract lines and every line that joins the gross, adds the two new lines in their place
 * (separate supplies and pure-agent lines stay as they are).
 */
export function applyContract(items: readonly InvoiceItem[], lines: Record<string, SoLine>, s: SoSplit, o: ContractOpts): { items: InvoiceItem[]; lines: Record<string, SoLine>; price_includes_tax: false } {
  const { join } = contractGross(items, lines);
  const drop = new Set(join);
  const keep = items.filter((it) => !drop.has(it.id));
  const keptLines = Object.fromEntries(Object.entries(lines).filter(([id]) => !drop.has(id)));
  const made = contractLines(s, o);
  // QA26 W3: the shares are values before GST: a bill typed GST-inclusive is switched to exclusive, or GST is taken twice.
  return { items: [...made.items, ...keep], lines: { ...keptLines, ...made.lines }, price_includes_tax: false };
}
