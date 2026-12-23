/** "Paste an order": the text parser, the item matcher, and that added lines equal those of a normal pick. */
import { resetStorage } from './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_LINES, latin, makeOrderMatcher, orderSources, parseOrder, freeLine, resolveQty, unitCode, type OrderLine } from '../src/lib/paste-order.ts';
import type { InvoiceItem } from '../src/types/invoice.ts';
import type { StockItem } from '../src/lib/inventory.ts';

beforeEach(() => resetStorage());

const short = (l: OrderLine) => [l.qty, l.unit ?? '', l.name, l.rate ?? 0, l.note ?? ''];
const one = (text: string) => {
  const p = parseOrder(text);
  assert.equal(p.lines.length, 1, `${text} → ${JSON.stringify(p)}`);
  return short(p.lines[0]);
};

test('one line: quantity, unit, rate and name', () => {
  const cases: [string, (string | number)[]][] = [
    ['5 kg sugar', [5, 'KG', 'sugar', 0, '']],
    ['sugar 5kg', [5, 'KG', 'sugar', 0, '']],
    ['sugar-5kg', [5, 'KG', 'sugar', 0, '']],
    ['Rice - 2 bags @ 1200', [2, 'BAG', 'Rice', 1200, '']],
    ['१० साबुन', [10, '', 'साबुन', 0, '']],
    ['आधा किलो चीनी', [0.5, 'KG', 'चीनी', 0, '']],
    ['1/2 kg jeera', [0.5, 'KG', 'jeera', 0, '']],
    ['1½ kg paneer', [1.5, 'KG', 'paneer', 0, '']],
    ['1.5 kg paneer', [1.5, 'KG', 'paneer', 0, '']],
    ['two bags cement', [2, 'BAG', 'cement', 0, '']],
    ['soap*10', [10, '', 'soap', 0, '']],
    ['qty: 4 brooms', [4, '', 'brooms', 0, '']],
    ['*Milk* 2 ltr', [2, 'LTR', 'Milk', 0, '']],
    ['sugar 2 kg = 90', [2, 'KG', 'sugar', 45, '']],
    ['sugar = 5', [5, '', 'sugar', 0, '']],
    ['2 dozen eggs @ 84/doz', [2, 'DOZ', 'eggs', 84, '']],
    ['please send 3 pkt maggi bhaiya', [3, 'PKT', 'maggi', 0, '']],
    ['चावल 2 किलो ₹60', [2, 'KG', 'चावल', 60, '']],
  ];
  for (const [text, want] of cases) assert.deepEqual(one(text), want, text);
});

test('a pack size in the name is never the quantity when another quantity exists', () => {
  assert.deepEqual(one('2 atta 10kg'), [2, '', 'atta 10kg', 0, '']);
  assert.deepEqual(one('atta 10kg 2'), [2, '', 'atta 10kg', 0, '']);
  assert.deepEqual(one('sunflower oil 1L x 3'), [3, '', 'sunflower oil 1L', 0, '']);
  assert.deepEqual(one('oil 1Lx3'), [3, '', 'oil 1L', 0, '']);
  assert.deepEqual(one('5 x 200g soap'), [5, '', '200g soap', 0, '']);
  assert.deepEqual(one('tea 250gm 2 pkt Rs. 60/-'), [2, 'PKT', 'tea 250gm', 60, '']);
  assert.deepEqual(one('basmati 1121 rice 5 kg'), [5, 'KG', 'basmati 1121 rice', 0, '']);
});

test('numbers that can be read two ways are flagged, with the other reading kept', () => {
  assert.equal(one('1121 basmati 5kg')[4], 'unsure');
  assert.equal(one('sugar 5 kg 225')[4], 'unsure', 'a big number after a weight may be the price');
  assert.equal(one('sugar 5 kg 225')[0], 5);
  assert.equal(one('rice 1200')[4], 'unsure');
  const star = parseOrder('5 star 10').lines[0];
  assert.equal(star.note, 'unsure');
  assert.ok(star.alts?.some((a) => a.qty === 10 && a.name === '5 star'));
});

test('no quantity: one is assumed and said', () => {
  assert.deepEqual(one('photo paper 4x6'), [1, '', 'photo paper 4x6', 0, 'noqty']);
  assert.deepEqual(one('A4 paper'), [1, '', 'A4 paper', 0, 'noqty']);
  assert.equal(parseOrder('sugar\natta\noil').lines.every((l) => l.note === 'noqty' && l.qty === 1), true);
  assert.deepEqual(parseOrder('Sugar\n5 kg\nAtta').lines.map(short), [[5, 'KG', 'Sugar', 0, ''], [1, '', 'Atta', 0, 'noqty']]);
});

test('WhatsApp headers, chat, totals and phone numbers are not items', () => {
  const p = parseOrder([
    '[12/05/26, 10:14 am] Ramesh: 5 kg sugar',
    '[12/05/26, 10:14:33\u202fPM] Ramesh Kumar 2: Good morning',
    '12/05/26, 10:14 - Messages and calls are end-to-end encrypted.',
    '12/05/2026, 10:15 pm - +91 98200 00000: 2 soap',
    'Total 5000', '9876543210', 'https://maps.example/x', '\ud83d\ude4f\ud83d\ude4f', '<Media omitted>',
  ].join('\n'));
  assert.deepEqual(p.lines.map(short), [[5, 'KG', 'sugar', 0, ''], [2, '', 'soap', 0, '']]);
  assert.equal(p.skipped.length, 7, 'and each one is reported');
});

test('lists: numbers, bullets, commas', () => {
  const want = [[5, 'KG', 'sugar', 0, ''], [2, '', 'atta 10kg', 0, ''], [3, '', 'soap', 0, '']];
  assert.deepEqual(parseOrder('1. 5 kg sugar\n2) 2 atta 10kg\n(3) 3 soap').lines.map(short), want);
  assert.deepEqual(parseOrder('- 5 kg sugar\n• 2 atta 10kg\n* 3 soap').lines.map(short), want);
  assert.deepEqual(parseOrder('1\ufe0f\u20e3 5 kg sugar\n2\ufe0f\u20e3 2 atta 10kg\n3\ufe0f\u20e3 3 soap').lines.map(short), want);
  assert.deepEqual(parseOrder('sugar 5kg, 2 atta 10kg and 3 soap').lines.map(short), want);
  assert.deepEqual(parseOrder('1 sugar 5 kg\n2 atta 3 pkt\n3 soap 10').lines.map((l) => [l.qty, l.name]), [[5, 'sugar'], [3, 'atta'], [10, 'soap']]);
  assert.deepEqual(parseOrder('1 sugar\n2 atta').lines.map((l) => l.qty), [1, 2], 'without other numbers these are quantities');
  assert.deepEqual(one('rice 2 bags @ 1,200'), [2, 'BAG', 'rice', 1200, ''], 'a comma inside a number does not split');
});

test('rows copied from a sheet', () => {
  const want = [[2, '', 'Atta 10kg', 450, ''], [5, '', 'Soap', 1020.5, '']];
  assert.deepEqual(parseOrder('Atta 10kg\t2\t450\r\nSoap\t5\t₹1,020.50\r\n').lines.map(short), want);
  assert.deepEqual(parseOrder('1\tAtta 10kg\t2\t450\n2\tSoap\t5\t1020.5').lines.map(short), want);
  assert.deepEqual(parseOrder('S.No.\tItem\tHSN\tQty\tRate\n1\tAtta 10kg\t1101\t2\t450\n2\tSoap\t3401\t5\t1020.5').lines.map(short), want);
  assert.deepEqual(parseOrder('2\tAtta 10kg').lines.map(short), [[2, '', 'Atta 10kg', 0, '']]);
  assert.deepEqual(parseOrder('Sugar\t5 kg\t45').lines.map(short), [[5, 'KG', 'Sugar', 45, '']]);
});

test('hostile text: bounded, quick, never throws', () => {
  const t0 = performance.now();
  for (const s of ['9 a,', '*', '1 ', '1,', 'a and ', '=', '\t', '(', '1/2 ', 'x', '[1/1/11, 1:11 ', '\u0930\u0941', '@ ', '5 kg x ']) {
    const p = parseOrder(s.repeat(100000));
    assert.ok(p.lines.length <= MAX_LINES + 1);
    assert.equal(p.cut, true);
    for (const l of p.lines) assert.ok(l.qty > 0 && Number.isFinite(l.qty) && l.name.length <= 400);
  }
  assert.ok(performance.now() - t0 < 8000);
  const many = parseOrder(Array.from({ length: 500 }, (_, i) => `${i + 1} item${i}`).join('\n'));
  assert.equal(many.lines.length, MAX_LINES);
  assert.equal(many.cut, true);
  for (const s of ['', '   \n\t\n', '...', '0 sugar', '-', '5', '99999999999 sugar', '<img src=x onerror=1> 2']) assert.doesNotThrow(() => parseOrder(s));
  assert.equal(one('0 sugar')[4], 'noqty');
  assert.equal(parseOrder(undefined as unknown as string).lines.length, 0);
});

test('Devanagari is spelled in Latin letters for matching', () => {
  assert.deepEqual(['सरसों', 'नमक', 'टमाटर', 'साबुन', 'चावल', 'घी', 'Sugar'].map(latin), ['sarson', 'namak', 'tamatar', 'sabun', 'chaval', 'ghi', 'Sugar']);
  assert.deepEqual(['किलो', 'लीटर', 'पैकेट', 'दर्जन', 'Kgs.', 'NOS', 'zzz'].map(unitCode), ['KG', 'LTR', 'PKT', 'DOZ', 'KG', 'PCS', undefined]);
});

/* ── Matching ── */

const I = (name: string, unit = 'NOS', extra: Partial<InvoiceItem> = {}): InvoiceItem => ({ id: name, name, type: 'Product', hsn: '', unit, quantity: 1, rate: 10, amount: 0, ...extra });
const shop = [
  I('Sugar', 'KG'), I('Aashirvaad Atta 10kg'), I('Aashirvaad Atta 5kg'), I('Basmati Rice', 'KG'), I('Sona Masoori Rice', 'KG'), I('Fortune Sunflower Oil 1L'),
  I('Lux Soap', 'NOS', { short_code: 'LX', barcode: '8901030865275' }), I('5 Star'), I('Tata Salt 1 kg'), I('Eggs'), I('Tea', 'KG'), I('Milk', 'LTR'), I('Red Label Tea Leaf Powder 250g'),
];
const matcher = makeOrderMatcher(shop);
const m = (text: string, fn = matcher) => {
  const r = fn(parseOrder(text).lines[0]);
  return { state: r.state, item: r.item?.name, qty: r.qty, rate: r.rate, reasons: r.reasons, choices: r.choices.map((c) => c.name) };
};

test('sure matches: brand left out, Hindi, everyday words, codes', () => {
  for (const [text, item, qty] of [
    ['5 kg sugar', 'Sugar', 5], ['चीनी 2 किलो', 'Sugar', 2], ['chini 2kg', 'Sugar', 2], ['2 atta 10kg', 'Aashirvaad Atta 10kg', 2], ['१० साबुन', 'Lux Soap', 10],
    ['sun flower oil 1 litre x 3', 'Fortune Sunflower Oil 1L', 3], ['500 gm tea', 'Tea', 0.5], ['दूध 2 लीटर', 'Milk', 2], ['LX 4', 'Lux Soap', 4], ['2 dozen eggs', 'Eggs', 24],
  ] as const) {
    const r = m(text);
    assert.deepEqual([r.state, r.item, r.qty], ['sure', item, qty], `${text} → ${JSON.stringify(r)}`);
  }
});

test('near-equal items are never picked silently', () => {
  const rice = m('2 rice');
  assert.equal(rice.state, 'check');
  assert.equal(rice.item, undefined);
  assert.deepEqual(rice.choices, ['Basmati Rice', 'Sona Masoori Rice']);
  assert.deepEqual(m('10 kg atta').choices, ['Aashirvaad Atta 10kg', 'Aashirvaad Atta 5kg'], 'the pack of that size comes first');
  assert.equal(m('10 kg atta').item, undefined);
  assert.equal(m('atta 20kg x 1').item, undefined, 'a size the shop does not have');
  const both = makeOrderMatcher([I('Sugar', 'KG'), I('Sugar 5kg')]);
  assert.deepEqual([m('5 kg sugar', both).state, m('5 kg sugar', both).item], ['check', undefined], 'loose or the 5 kg pack?');
  assert.equal(m('2 kg sugar', both).item, 'Sugar');
  const twins = makeOrderMatcher([I('Soap', 'NOS', { id: 'a' }), I('Soap', 'NOS', { id: 'b' })]);
  assert.equal(m('2 soap', twins).choices.length, 2);
});

test('one item, but something to check', () => {
  assert.deepEqual([m('sunfloer oil 2').state, m('sunfloer oil 2').item, m('sunfloer oil 2').reasons], ['check', 'Fortune Sunflower Oil 1L', ['name']]);
  assert.deepEqual(m('sugar').reasons, ['noqty']);
  assert.deepEqual(m('2 bags basmati rice').reasons, ['unit']);
  assert.deepEqual([m('5 star 10').item, m('5 star 10').qty, m('5 star 10').state], ['5 Star', 10, 'check']);
  assert.deepEqual([m('3 kg tata salt').qty, m('3 kg tata salt').reasons], [3, ['pack']]);
  assert.equal(m('label 2').state, 'check', 'one word of a long name');
});

test('not found', () => {
  for (const t of ['unobtainium 2', 'red rose 3', 'zz', '<script>alert(1)</script> 2']) {
    const r = m(t);
    assert.deepEqual([r.state, r.item, r.choices.length], ['none', undefined, 0], t);
  }
  assert.equal(makeOrderMatcher([])(parseOrder('5 kg sugar').lines[0]).state, 'none');
});

test('quantity and rate move to the unit the item is sold in', () => {
  const rice = { name: 'Rice', unit: 'KG', alt_units: [{ unit: 'BAG', factor: 25 }] } as StockItem;
  assert.deepEqual(resolveQty({ qty: 2, unit: 'BAG', name: 'rice', rate: 1200 }, I('Rice', 'KG'), rice), { qty: 50, rate: 48 });
  assert.deepEqual(resolveQty({ qty: 2, unit: 'DOZ', name: 'eggs', rate: 84 }, I('Eggs')), { qty: 24, rate: 7 });
  assert.deepEqual(resolveQty({ qty: 250, unit: 'GM', name: 'tea', rate: 400 }, I('Tea', 'KG')), { qty: 0.25, rate: 400 });
  assert.deepEqual(resolveQty({ qty: 2, name: 'atta 10kg' }, I('Loose Atta', 'KG')), { qty: 20, reason: 'pack' });
  assert.deepEqual(resolveQty({ qty: 7, unit: 'KG', name: 'atta' }, I('Atta 5kg')), { qty: 7, reason: 'unit' });
});

test('a free-text line keeps its amount in units a bill uses', () => {
  assert.deepEqual(freeLine({ qty: 500, unit: 'GM', name: 'dhania', rate: 120 }), { name: 'dhania', qty: 0.5, rate: 120, unit: 'KG' });
  assert.deepEqual(freeLine({ qty: 2, unit: 'DOZ', name: 'banana', rate: 60 }), { name: 'banana', qty: 24, rate: 5, unit: 'PCS' });
  assert.deepEqual(freeLine({ qty: 2, unit: 'BAG', name: 'cement' }), { name: 'cement', qty: 2, unit: 'BAG' });
  assert.deepEqual(freeLine({ qty: 3, name: 'tape' }), { name: 'tape', qty: 3 });
});

test('200 lines against 20,000 items stays quick', () => {
  const big = Array.from({ length: 20000 }, (_, i) => I(`Item brand${((i * 7919) % 9973).toString(36)} kind${(i % 977).toString(36)} ${i}`));
  const t0 = performance.now();
  const fn = makeOrderMatcher(big);
  for (const l of parseOrder(Array.from({ length: 200 }, (_, i) => `2 brnd${i} knd${i}`).join('\n')).lines) fn(l);
  assert.ok(performance.now() - t0 < 6000);
});

test('stock items that are not in the catalogue can be ordered too', () => {
  const list = orderSources([I('Sugar', 'KG')], [{ id: 's1', name: 'sugar', unit: 'KG' }, { id: 's2', name: 'Ghee', unit: 'KG', sale_rate: 600, tax_rate: 12, hsn: '0405' }] as StockItem[]);
  assert.deepEqual(list.map((i) => [i.name, i.rate, i.tax_rate]), [['Sugar', 10, undefined], ['Ghee', 600, 12]]);
});

/* ── Adding ── */

test('editor: added lines equal those of a normal pick (level, slab, scheme, HSN, GST); a kept rate wins', async () => {
  const { useInvoiceStore } = await import('../src/store/useInvoiceStore.ts');
  const { KEYS, setTable } = await import('../src/lib/storage.ts');
  const { priceLevelsDb, schemesDb } = await import('../src/lib/pricing.ts');
  const { pickCatalogItem, setLineQuantity, setLineRate, afterLineChange } = await import('../src/components/creator/pricing-actions.ts');
  const { addOrderLines } = await import('../src/components/creator/paste-lines.ts');
  const items = [
    I('Rice 5 kg', 'BAG', { id: 'rice', hsn: '1006', rate: 400, tax_rate: 5, qty_slabs: [{ min_qty: 10, rate: 350 }] }),
    I('Soap', 'NOS', { id: 'soap', hsn: '3401', rate: 30, tax_rate: 18, cess_rate: 1 }),
  ];
  setTable(KEYS.items, items);
  priceLevelsDb.save({ id: 'ws', name: 'Wholesale', percent_off: 10 });
  setTable(KEYS.clients, [{ id: 'c1', name: 'Asha', price_level: 'ws' }]);
  schemesDb.save({ id: 'sc', item_id: 'soap', item_name: 'Soap', buy_qty: 2, free_qty: 1 } as never);

  const start = () => {
    useInvoiceStore.getState().newDraft();
    useInvoiceStore.getState().patch({ client: { ...useInvoiceStore.getState().client, id: 'c1', name: 'Asha' } } as never);
  };
  const lines = () => {
    const ids = new Map(useInvoiceStore.getState().items.map((l, i) => [l.id, i]));
    return useInvoiceStore.getState().items.filter((l) => l.name).map(({ id: _id, ...l }) => ({ ...l, ...(l.free_of ? { free_of: ids.get(l.free_of) } : {}) }));
  };
  const byHand = (rate?: number) => {
    start();
    items.forEach((it, i) => {
      const before = new Set(useInvoiceStore.getState().items.map((l) => l.id));
      if (i) useInvoiceStore.getState().addItem();
      const id = i ? useInvoiceStore.getState().items.find((l) => !before.has(l.id))!.id : useInvoiceStore.getState().items[0].id;
      pickCatalogItem(id, it);
      setLineQuantity(id, 12);
      if (i && rate) setLineRate(id, rate);
    });
    afterLineChange();
    return lines();
  };
  const fn = makeOrderMatcher(items);
  const picks = parseOrder('12 rice 5kg\n12 soap @ 25').lines.map((l) => fn(l)).map((r) => ({ item: r.item, name: r.item!.name, qty: r.qty, rate: r.rate }));

  const plain = byHand();
  start();
  addOrderLines(picks.map(({ rate: _rate, ...p }) => p));
  assert.deepEqual(lines(), plain);
  assert.equal(plain[0].rate, 350, 'the slab applied');
  assert.equal(plain[0].hsn, '1006');
  assert.ok(plain.some((l) => l.free_of !== undefined), 'the scheme gave its free line');

  const kept = byHand(25);
  start();
  addOrderLines(picks);
  assert.deepEqual(lines(), kept);
  assert.equal(kept[1].rate, 25);

  start();
  addOrderLines([{ name: 'Gift wrap', qty: 2, rate: 15, unit: 'MTR' }]);
  assert.deepEqual(useInvoiceStore.getState().items.map((l) => [l.name, l.quantity, l.unit, l.rate, l.amount]), [['Gift wrap', 2, 'MTR', 15, 30]], 'a free-text line fills the blank one');
});

test('counter: a pasted order goes through the path of a picked item; the dialog never writes by itself', () => {
  const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  const pos = src('pages/Pos.tsx');
  assert.match(pos, /const addOrder = async[\s\S]{0,500}await addPicked\(p\.item, p\.qty, p\.rate\)/);
  assert.match(pos, /else addSource\(source, qty, rate\);/);
  const dialog = src('components/orders/PasteOrderDialog.tsx');
  assert.doesNotMatch(dialog, /useInvoiceStore|setTable|localDb/);
  assert.equal(dialog.match(/onAdd\(/g)?.length, 2, 'only the Add button and its Ctrl+Enter add');
});
