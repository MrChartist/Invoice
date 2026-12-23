/** R22-C2: prints the handover pack of a job from its saved installation record (A4, English and Hindi labels). */
import { soT } from '../../i18n/areas/solar-r22a';
import { soCT } from '../../i18n/areas/solar-r22c';
import { amcDb } from '../../lib/amc';
import { escHtml } from '../../lib/html-esc';
import { localDb } from '../../lib/localDb';
import { PRINT_FONT, PRINT_FONT_FACE } from '../../lib/print-fonts';
import { formatDate } from '../../lib/utils';
import { cmcOfJob } from '../../lib/solar/so-cmc';
import { kwp, rupees } from '../../lib/solar/so-fmt';
import { handoverModel } from '../../lib/solar/so-handover';
import type { InstItem } from '../../lib/solar/so-install';
import { soDefaultsFor } from '../../lib/solar/so-settings';
import type { SolarJob } from '../../types/solar-r22';
import { printPage } from './so-desk-ui';

export async function printPack(j: SolarJob, items: readonly (InstItem & { warranty_months?: number })[]) {
  await Promise.all([soT.load(), soCT.load()]).catch(() => undefined);
  const L = (t: typeof soT | typeof soCT, k: string) => { const en = (t.en as Record<string, string>)[k]; const hi = (t.hi as Record<string, string>)[k]; return escHtml(hi && hi !== en ? `${en} / ${hi}` : en); };
  const c = cmcOfJob(j.id, amcDb.all());
  const years = soDefaultsFor(localDb.settings.get().solar_kind).cmc_years;
  const m = handoverModel(j, items, c, years);
  const client = localDb.clients.getAll().find((x) => x.id === j.client_id);
  const me = localDb.settings.activeProfile();
  const tr = (cells: (string | number | undefined)[]) => `<tr>${cells.map((x) => `<td>${escHtml(x ?? '-')}</td>`).join('')}</tr>`;
  const kv: [string, string | undefined][] = [
    [L(soT, 'client'), [client?.name, client?.phone].filter(Boolean).join(', ')], [L(soT, 'address'), `${j.site.address} (${j.site.state_code})`],
    [L(soT, 'discom'), `${j.discom}, ${j.consumer_no}${j.portal_app_no ? `, ${j.portal_app_no}` : ''}`], [L(soT, 'dcKwp'), `${kwp(j.dc_kwp)}${j.modules ? ` (${j.modules.count} × ${j.modules.wp} Wp)` : ''}${j.inverter_kw ? `, ${j.inverter_kw} kW` : ''}`],
    [L(soCT, 'on'), j.stages.commissioned && formatDate(j.stages.commissioned)], [L(soT, 'netMeter'), m.netMeter && formatDate(m.netMeter)],
    [L(soT, 'subsidy'), `${rupees(m.cfa.expected)}${m.cfa.credited ? `; ${rupees(m.cfa.credited)} ${m.cfa.on ? formatDate(m.cfa.on) : ''}` : ''}`],
    [L(soCT, 'installer'), [me?.companyName, me?.companyPhone, me?.companyEmail].filter(Boolean).join(', ')],
  ];
  const warr = soCT.en.warr.split(',').map((en, i) => `${en}${soCT.hi.warr !== soCT.en.warr ? ` / ${soCT.hi.warr.split(',')[i]}` : ''}`);
  const terms = m.cmc ? `<p><strong>${L(soT, 'cmc')}</strong>: ${escHtml(soCT.en.terms.replace('{y}', String(m.cmc.years)).replace('{s}', formatDate(m.cmc.start)).replace('{e}', formatDate(m.cmc.end)))}</p>` : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${L(soCT, 'pack')}</title><style>${PRINT_FONT_FACE}@page{size:A4;margin:14mm}body{font-family:${PRINT_FONT};font-size:12px}table{border-collapse:collapse;width:100%;margin:6px 0}td,th{border:1px solid;padding:3px 6px;text-align:left;vertical-align:top}</style></head><body>
<h2>${L(soCT, 'pack')}: ${L(soT, 'plant')}</h2><table>${kv.map(([k, v]) => `<tr><th>${k}</th><td>${escHtml(v || '-')}</td></tr>`).join('')}</table>
<h3>${L(soCT, 'serials')}</h3><table>${m.serials.map((g) => tr([g.item, g.list.join(', ')])).join('') || tr(['-'])}</table>
<h3>${L(soCT, 'lots')}</h3><table>${m.lots.map((l) => tr([l.item, l.cert, l.qty])).join('') || tr(['-'])}</table>
<table>${warr.map((w, i) => `<tr><th>${escHtml(w)}</th><td>${escHtml(m.warranty[i] ?? '-')}</td></tr>`).join('')}</table>${terms}<p>${L(soT, 'wp')}</p></body></html>`;
  printPage(html, `handover-${j.consumer_no}.html`);
}
