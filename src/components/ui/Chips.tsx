/** One choice out of a few, as a row of chips. */
import own from '../fuel/fuel.module.css';

export const Chips = <T extends string>({ label, ids, name = (x) => x, value, on, hook }: { label: string; ids: readonly T[]; name?: (id: T) => string; value: T | ''; on: (v: T) => void; hook?: string }) => (
  <div className={own.chips} role="group" aria-label={label}>{ids.map((x) => <button key={x} type="button" className="chip" aria-pressed={x === value} onClick={() => on(x)} {...(hook ? { [hook]: x } : {})}>{name(x)}</button>)}</div>
);
