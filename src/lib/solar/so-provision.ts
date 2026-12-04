/**
 * R22-C4 optional CMC provision (off unless `solar_settings.cmc_provision_per_kwp` is set; SO15 ★, SO37): at the job bill
 * Dr CMC expense | Cr Provision for CMC = kWp × rate, released evenly over the CMC years, one journal per FY per job, on
 * each anniversary of the start (commissioning, else the bill date). Pure: `so-recv-io.ts` posts through `saveVoucher`.
 * Your CA decides whether to provide at all (AS 29 / Ind AS 37).
 */
import { addYears } from './so-cmc';

/** Indian FY label of a day (`2026-27`). */
export const fyOf = (d: string): string => {
  const y = +d.slice(0, 4) - (+d.slice(5, 7) < 4 ? 1 : 0);
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
};

export interface ProvStep { key: string; date: string; amount: number }

/** The provision journal (`key: 'create'`) and its yearly releases (`key` = FY label); null when off or nothing to provide. */
export function provisionPlan(kwp: number, rate: number | undefined, billDate: string, start: string, years: number): ProvStep[] | null {
  const amount = Math.round(kwp * (rate ?? 0) * 100) / 100;
  if (!(amount > 0) || !(years >= 1)) return null;
  const each = Math.floor((amount / years) * 100) / 100;
  const steps: ProvStep[] = [{ key: 'create', date: billDate, amount }];
  for (let k = 1; k <= years; k++) {
    const date = addYears(start, k);
    steps.push({ key: fyOf(date), date, amount: k < years ? each : Math.round((amount - each * (years - 1)) * 100) / 100 });
  }
  return steps;
}
