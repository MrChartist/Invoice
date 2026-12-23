/** Bank statement files of every shape → rows (all data fictional; no real bank file is used). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readStatementFile, StatementFileError } from '../src/lib/statement-file.ts';
import { decodeRk, readXls } from '../src/lib/xls.ts';
import { ofxDay } from '../src/lib/statement-text.ts';
import { makeStatement, parseBankStatement, splitDuplicates } from '../src/lib/bank-recon.ts';
import { TableLimitError } from '../src/lib/csv.ts';
import { writeXlsx } from '../src/lib/xlsx.ts';
import { bof, bytes, cell, cfb, eof, f64, pos, rec, rkFloat, rkInt, sst, u16, u32, workbook, xlStr } from './helpers/xls-builder.ts';

const enc = (s: string) => new TextEncoder().encode(s);
const parse = async (data: string | Uint8Array, name = 'st.xls') => parseBankStatement(await readStatementFile(typeof data === 'string' ? enc(data) : data, name));
const lines = async (data: string | Uint8Array, name?: string) =>
  (await parse(data, name)).lines.map((l) => [l.date, l.narration, l.ref, l.debit, l.credit, l.balance]);
const code = (c: string) => (e: unknown) => e instanceof StatementFileError && e.code === c;

/* ── binary .xls ── */

const HEAD = ['Txn Date', 'Narration', 'Ref No', 'Debit', 'Credit', 'Balance'];
const statementBook = (max?: number, pad = 0) => {
  const strings = [...HEAD, 'UPI/BHARAT TRADERS/412345678901', 'भारत ट्रेडर्स NEFT', 'Demo Co-operative Bank'].map((text, i) => ({ text, runs: i === 6 ? 2 : 0, ext: i === 7 ? 30 : 0 }));
  const cells = [
    cell.sst(0, 0, 8),
    ...HEAD.map((_, c) => cell.sst(2, c, c)),
    cell.number(3, 0, 46113, 1), cell.sst(3, 1, 6), cell.number(3, 2, 412345678901), cell.rk(3, 3, rkInt(125050, true)), cell.rk(3, 5, rkFloat(98749.5)),
    cell.rk(4, 0, rkInt(46114), 2), cell.sst(4, 1, 7), cell.label(4, 2, 'N0912'), cell.mulrk(4, 4, [rkInt(5000), rkInt(10374950, true)]),
  ];
  return bytes(workbook([{ cells }], { xfs: [0, 14, 164], formats: [[164, 'dd\\-mmm\\-yyyy']], globals: [sst(strings, max)] }), new Uint8Array(pad));
};
const EXPECTED = [
  ['2026-04-01', 'UPI/BHARAT TRADERS/412345678901', '412345678901', 1250.5, 0, 98749.5],
  ['2026-04-02', 'भारत ट्रेडर्स NEFT', 'N0912', 0, 5000, 103749.5],
];

test('xls: mini stream, normal stream, 4096-byte sectors and DIFAT all read the same', async () => {
  assert.ok(statementBook().length < 4096);
  assert.deepEqual(await lines(cfb(statementBook())), EXPECTED);
  assert.deepEqual(await lines(cfb(statementBook(undefined, 6000))), EXPECTED);
  assert.deepEqual(await lines(cfb(statementBook(undefined, 6000), 'Workbook', 12)), EXPECTED);
  assert.deepEqual(await lines(cfb(statementBook(undefined, 7_400_000))), EXPECTED); // 115 FAT sectors
  assert.deepEqual(await lines(statementBook()), EXPECTED); // bare BIFF8 stream
  assert.deepEqual(await lines(cfb(statementBook()), 'renamed.csv'), EXPECTED); // the extension does not matter
});

test('xls: strings split across CONTINUE at every offset', () => {
  const want = readXls(cfb(statementBook()));
  for (let max = 12; max < 120; max++) assert.deepEqual(readXls(cfb(statementBook(max))), want, `max ${max}`);
});

test('xls: a string may change width at a CONTINUE break', () => {
  const split = bytes(rec(0xfc, u32(1), u32(1), u16(4), [0, 65, 66]), rec(0x3c, [1, ...u16(0x20b9), ...u16(67)]));
  assert.deepEqual(readXls(workbook([{ cells: [cell.sst(0, 0, 0)] }], { globals: [split] })), [['AB₹C']]);
});

test('xls: RK variants', () => {
  assert.equal(decodeRk(rkInt(-7) | 0), -7);
  assert.equal(decodeRk(rkInt(-12345, true) | 0), -123.45);
  assert.equal(decodeRk(rkFloat(1.5) | 0), 1.5);
  assert.equal(decodeRk(rkFloat(-250, true) | 0), -2.5);
  assert.equal(decodeRk(rkInt(536870911) | 0), 536870911);
});

test('xls: formulas use the cached value, dates follow the 1904 flag, hidden sheets come last', () => {
  const special = (kind: number, v = 0) => [kind, 0, v, 0, 0, 0, 255, 255];
  const cells = [
    cell.formula(0, 0, f64(0.1 + 0.2)), cell.formula(0, 1, special(0)), rec(0x4bc, [1, 2]), cell.string('cached'),
    cell.formula(0, 2, special(1, 1)), cell.formula(0, 3, special(2, 7)), cell.formula(0, 4, special(3)), cell.string('stray'),
    cell.number(0, 5, 44651, 1), rec(0x205, pos(0, 6), [0, 0]), rec(0x205, pos(0, 7), [42, 1]),
    bof(0x20), cell.label(9, 9, 'inside a chart'), eof,
    cell.label(0, 8, 'end'),
  ];
  const book = workbook([{ cells: [cell.label(0, 0, 'hidden')], hidden: true }, { cells: [] }, { cells }], { xfs: [0, 14], globals: [rec(0x22, u16(1))] });
  assert.deepEqual(readXls(cfb(book)), [['0.3', 'cached', 'TRUE', '', '', '2026-04-01', 'FALSE', '', 'end']]);
});

test('xls: locked, old and non-workbook files get the save-as message', () => {
  const says = (data: Uint8Array, re: RegExp) => assert.throws(() => readXls(data), (e: Error) => code('xls')(e) && re.test(e.message) && /save it as Excel \.xlsx or CSV/.test(e.message));
  says(cfb(bytes(bof(5), rec(0x2f, u16(1), new Array(52).fill(7)), eof)), /password-protected/);
  says(cfb(new Uint8Array(5000), 'EncryptedPackage'), /password-protected/);
  says(cfb(bytes(bof(5, 0x500), eof), 'Book'), /old format/);
  says(cfb(bytes(bof(5, 0x500), eof)), /old format/);
  says(cfb(new Uint8Array(100), 'WordDocument'), /not an Excel workbook/);
});

test('xls: corrupt files end quickly in a readable error, never a raw one', () => {
  const good = cfb(statementBook(40));
  const check = (b: Uint8Array) => {
    try {
      readXls(b);
    } catch (e) {
      assert.ok(e instanceof StatementFileError || e instanceof TableLimitError, String(e));
    }
  };
  const started = Date.now();
  for (let n = 0; n < good.length; n += 37) check(good.slice(0, n));
  assert.throws(() => readXls(good.slice(0, 900)), code('xls'));
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let i = 0; i < 4000; i++) {
    const b = good.slice();
    for (let k = rand(6) + 1; k > 0; k--) b[rand(b.length)] = [0, 1, 255, rand(256)][rand(4)];
    check(b);
  }
  assert.ok(Date.now() - started < 30_000);

  // A FAT chain that points back at itself.
  const loop = cfb(statementBook(undefined, 6000));
  const fatAt = (new DataView(loop.buffer).getUint32(76, true) + 1) * 512;
  loop.set(u32(0), fatAt + 4);
  assert.throws(() => readXls(loop), code('xls'));
  // Cells past column IV, and a record longer than the stream.
  assert.throws(() => readXls(workbook([{ cells: [cell.label(0, 300, 'x')] }])), code('xls'));
  assert.throws(() => readXls(bytes(bof(5), u16(0x85), u16(9000))), code('xls'));
  assert.throws(() => readXls(workbook([{ cells: [cell.sst(0, 0, 5)] }])), code('xls'));
  // Text lengths that lie.
  assert.throws(() => readXls(workbook([{ cells: [rec(0x204, pos(0, 0), u16(60000), [0, 65])] }])), code('xls'));
  assert.ok(xlStr('₹')[2] === 1);
});

/* ── text files named .xls ── */

test('HTML table named .xls: spans, nested layout, missing end tags, entities', async () => {
  const html = `\r\n<html><head><style>td > a {}</style><title>x<table></title></head><body>
  <!-- <table><tr><td>ignored</td></tr></table> -->
  <table><tr><td><table><tr><td>Account No<td>XXXX4521</table></td></tr></table>
  <TABLE BORDER=1 width=5">
  <tr><th rowspan="2">Txn Date</th><th rowspan=2>Narration</th><th rowspan=2>Ref No</th><th colspan='2'>Amount in INR</th><th rowspan=2>Balance</th></tr>
  <tr><th>Debit</th><th>Credit</th></tr>
  <tr><td>01/04/2026</td><td title="a > b">UPI/ASHA &amp; SONS<br>P2M &lt;5</td><td>&nbsp;0012</td><td align=right>1,250.50</td><td>&nbsp;</td><td>98,749.50 Cr</td></tr>
  <tr><td>02/04/2026<td>NEFT &#8377; IN<td>N1<td><td>5,000.00<td>1,03,749.50 Cr
  </TABLE></body></html>`;
  const csv = await readStatementFile(enc(html), 'st.xls');
  const st = parseBankStatement(csv.replace('Txn Date,Narration,Ref No,Amount in INR,,Balance\r\n,,,Debit,Credit', 'Txn Date,Narration,Ref No,Debit,Credit,Balance'));
  assert.ok(!csv.includes('ignored'));
  assert.match(csv, /Account No,XXXX4521\r\n/);
  assert.match(csv, /\r\n,,,Debit,Credit\r\n/); // the header's rowspans keep the second header row in place
  assert.deepEqual(st.lines.map((l) => [l.date, l.narration, l.ref, l.debit, l.credit, l.balance]), [
    ['2026-04-01', 'UPI/ASHA & SONS P2M <5', '0012', 1250.5, 0, 98749.5],
    ['2026-04-02', 'NEFT ₹ IN', 'N1', 0, 5000, 103749.5],
  ]);
});

test('tab-separated text named .xls, also UTF-16', async () => {
  const tsv = 'Account Name\t:DEMO TRADERS\r\nAddress\t:12, Market Road, Pune, 411001\r\n\r\nTxn Date\tValue Date\tDescription\tRef No./Cheque No.\tDebit\tCredit\tBalance\r\n1 Apr 2026\t1 Apr 2026\tTO TRANSFER-UPI/DR/6091\t="0045"\t1,250.50\t \t98,749.50\r\n2 Apr 2026\t2 Apr 2026\tBY TRANSFER\t\t\t5,000.00\t1,03,749.50\r\n';
  const want = [['2026-04-01', 'TO TRANSFER-UPI/DR/6091', '0045', 1250.5, 0, 98749.5], ['2026-04-02', 'BY TRANSFER', '', 0, 5000, 103749.5]];
  assert.deepEqual(await lines(tsv), want);
  const wide = bytes(...[...tsv].map((c) => u16(c.charCodeAt(0))));
  assert.deepEqual(await lines(bytes([255, 254], wide)), want);
  assert.deepEqual(await lines(wide), want);
});

test('SpreadsheetML XML named .xls', async () => {
  const c = (type: string, v: string, attrs = '') => `<Cell${attrs}><Data ss:Type="${type}">${v}</Data></Cell>`;
  const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Worksheet ss:Name="Blank"><Table><Row/></Table></Worksheet>
<Worksheet ss:Name="St"><Table>
<Row>${c('String', 'Demo Bank', ' ss:MergeAcross="3"')}${c('String', 'E')}</Row>
<Row>${['Date', 'Narration', 'Debit', 'Credit', 'Balance'].map((h) => c('String', h)).join('')}</Row>
<Row>${c('DateTime', '2026-04-01T00:00:00.000')}${c('String', 'UPI A &amp; B')}${c('Number', '0.30000000000000004')}${c('Number', '9', ' ss:Index="5"')}</Row>
</Table></Worksheet><Worksheet ss:Name="Z"><Table><Row>${c('String', 'later')}</Row></Table></Worksheet></Workbook>`;
  assert.equal(await readStatementFile(enc(xml), 'a.xls'), 'Demo Bank,,,,E\r\nDate,Narration,Debit,Credit,Balance\r\n2026-04-01,UPI A & B,0.3,,9\r\n');
});

/* ── OFX / QIF ── */

const SGML = `OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nCHARSET:1252\r\n\r\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>INR<BANKACCTFROM><BANKID>DEMO0001<ACCTID>00014521</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20260401<DTEND>20260430
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260401120000[+5.5:IST]<TRNAMT>-1250.50<FITID>1<CHECKNUM>000123<NAME>ASHA & SONS<MEMO>UPI ASHA & SONS</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260401190000[0:GMT]<TRNAMT>5000.00<FITID>2<NAME>BHARAT<MEMO>NEFT</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>1<DTASOF>20260430</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
const OFX_LINES = [['2026-04-01', 'UPI ASHA & SONS', '000123', 1250.5, 0, undefined], ['2026-04-02', 'BHARAT NEFT', '', 0, 5000, undefined]];

test('OFX: SGML, XML, unsigned amounts, several accounts', async () => {
  assert.deepEqual(await lines(SGML, 'st.ofx'), OFX_LINES);
  const xml = `<?xml version="1.0"?>\n<?OFX OFXHEADER="200"?>\n<OFX><STMTRS><ACCTID>1</ACCTID><BANKTRANLIST>
<STMTTRN>\n<TRNTYPE>DEBIT</TRNTYPE>\n<DTPOSTED>20260401</DTPOSTED><TRNAMT>1250.50</TRNAMT><CHECKNUM>000123</CHECKNUM><NAME/><MEMO><![CDATA[UPI ASHA & SONS]]></MEMO><BANKACCTTO><ACCTID>9</ACCTID></BANKACCTTO></STMTTRN>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20260402</DTPOSTED><TRNAMT>5000</TRNAMT><NAME>BHARAT NEFT</NAME></STMTTRN></BANKTRANLIST></STMTRS></OFX>`;
  assert.deepEqual(await lines(xml, 'st.ofx'), OFX_LINES);
  const second = SGML.slice(SGML.indexOf('<STMTRS>'), SGML.indexOf('</STMTRS>') + 9).replace('00014521', '00019999');
  await assert.rejects(parse(SGML.replace('</OFX>', `${second}</OFX>`), 'x.ofx'), code('many'));
  assert.equal(ofxDay('20260331183000[0:GMT]'), '2026-04-01');
  assert.equal(ofxDay('20260331'), '2026-03-31');
  assert.equal(ofxDay('20260231'), '');
});

test('QIF: day-first unless the file proves otherwise, opening balance is not a receipt', async () => {
  const qif = "!Type:Bank\nD1/4'26\nT1,00,000.00\nPOpening Balance\nL[Demo]\n^\nD13/04/2026\nT-1,250.50\nN000123\nPASHA\nMUPI\nSGoods\n$-1250.50\n^\nD05/04/26\nU5,000.00\nPBHARAT\n^\n";
  const st = await parse(qif, 'st.qif');
  assert.equal(st.openingBalance, 100000);
  assert.deepEqual(st.lines.map((l) => [l.date, l.narration, l.ref, l.debit, l.credit]), [['2026-04-13', 'ASHA UPI', '000123', 1250.5, 0], ['2026-04-05', 'BHARAT', '', 0, 5000]]);
  const us = await parse('!Type:Bank\nD04/13/2026\nT-1\nPA\n^\nD04/05/2026\nT2\nPB\n^', 'st.qif');
  assert.deepEqual(us.lines.map((l) => l.date), ['2026-04-13', '2026-04-05']);
  const acc = (n: string) => `!Account\nN${n}\nTBank\n^\n!Type:Bank\nD01/04/2026\nT5\nPX\n^\n`;
  assert.equal((await parse(acc('One'), 'a.qif')).lines.length, 1);
  await assert.rejects(parse(acc('One') + acc('Two'), 'a.qif'), code('many'));
});

/* ── what must not change, and what must be refused ── */

test('CSV and XLSX behave as before; a re-import from .xls is recognised as a duplicate', async () => {
  const csv = '\ufeffDate,Narration,Debit,Credit\r\n01/04/2026,"caf\ufffd, x",5,\r\n';
  assert.equal(await readStatementFile(enc(csv), 'a.csv'), csv.slice(1));
  assert.equal(await readStatementFile(enc('Date,Narration\tx,Debit\n'), 'a.txt'), 'Date,Narration\tx,Debit\n');
  assert.equal(await readStatementFile(await writeXlsx([{ name: 'S', rows: [['Date', 'Amount'], ['a', 5]] }]), 'wrong.xls'), 'Date,Amount\r\na,5\r\n');
  const csvOfSame = 'Txn Date,Narration,Ref No,Debit,Credit,Balance\n01/04/2026,UPI/BHARAT TRADERS/412345678901,412345678901,"1,250.50",,"98,749.50"\n';
  const first = parseBankStatement(csvOfSame);
  const again = await parse(cfb(statementBook()));
  assert.equal(splitDuplicates([makeStatement(first, first.lines, 'a.csv')], again.lines).duplicates.length, 1);
});

test('PDF, images and table-less pages are refused, never read as rows', async () => {
  await assert.rejects(parse('%PDF-1.7\n1 0 obj\n01/04/2026,500', 'st.csv'), code('pdf'));
  await assert.rejects(parse(bytes([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13, 0, 0]), 'st.xls'), code('unreadable'));
  await assert.rejects(parse('<html><body>Session expired</body></html>'), code('unreadable'));
  await assert.rejects(parse('MIME-Version: 1.0\nContent-Type: multipart/related'), code('xls'));
  await assert.rejects(parse(bytes([9, 0, 4, 0, 2, 0, 16, 0])), code('xls'));
  await assert.rejects(parse('<OFX></OFX>', 'a.ofx'), code('unreadable'));
});

test('hostile markup stays fast and bounded', async () => {
  const started = Date.now();
  for (const s of ['<table><tr>' + '<td '.repeat(200_000), '<table><tr><td>' + '<'.repeat(400_000), '<table>' + '<tr><td x=">'.repeat(60_000), '<table>'.repeat(5000), '<OFX>' + '<STMTTRN'.repeat(100_000), '<OFX>' + '<![CDATA['.repeat(100_000), '<table>' + '<script>'.repeat(50_000), '<table>' + '<tr><td colspan=1000 rowspan=999>'.repeat(100_000)]) {
    await readStatementFile(enc(s), 'a.xls').catch((e: Error) => assert.ok(e instanceof StatementFileError || e instanceof TableLimitError, String(e)));
  }
  assert.ok(Date.now() - started < 20_000);
});
