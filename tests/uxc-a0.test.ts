/**
 * UXC-A0: the contracts other UX-consistency lanes build on (docs/prd/ux-consistency.md section 3): useAsk, RowActions,
 * EmptyState size="sm", Field, and the inert data-* hooks. Source guards plus type checks (tsconfig.test.json).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import type { ComponentProps } from 'react';
import type { AskOptions, useAsk } from '../src/components/ui/ConfirmDialog.tsx';
import type { RowActions } from '../src/components/ui/HeaderActions.tsx';
import type { EmptyState } from '../src/components/ui/EmptyState.tsx';
import type { Field } from '../src/components/ui/TypedInput.tsx';

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');

// Type contracts: a wrong shape fails `tsc -p tsconfig.test.json`.
type Ask = ReturnType<typeof useAsk>;
const _ask: (o: AskOptions) => Promise<boolean> = null as unknown as Ask['ask'];
const _askOpts: AskOptions = { title: 'Delete invoice?', message: 'This cannot be undone.', confirmLabel: 'Delete', destructive: true };
const _row: ComponentProps<typeof RowActions> = {
  label: 'Actions for INV/FY26-27/0001',
  primary: null,
  more: [{ label: 'Edit', onSelect: () => {} }, false, { label: 'Delete', destructive: true, separator: true, onSelect: () => {} }],
};
const _empty: ComponentProps<typeof EmptyState>['size'] = 'sm';
type FieldProps = ComponentProps<typeof Field>;
const _fieldKeys: (keyof FieldProps)[] = ['label', 'optional', 'help', 'error', 'children'];
void [_ask, _askOpts, _row, _empty, _fieldKeys];

test('useAsk is exported next to ConfirmDialog and resolves through it', () => {
  const s = src('components/ui/ConfirmDialog.tsx');
  assert.match(s, /export function useAsk\(\)/);
  assert.match(s, /return \{ ask, askNode \};/);
  assert.match(s, /onConfirm=\{\(\) => req\.resolve\(true\)\}/);
  assert.match(s, /req\.resolve\(false\);/, 'Cancel / Escape answer false');
  assert.match(s, /data-autofocus=\{requireText \? undefined : true\}/, 'focus starts on Cancel');
});

test('RowActions: a quiet icon trigger with the text glyph, named by its label, on the shared Menu', () => {
  const s = src('components/ui/HeaderActions.tsx');
  assert.match(s, /export function RowActions\(/);
  assert.match(s, /triggerLabel=\{label\} triggerClassName="btn icon sm quiet"/);
  assert.match(s, /⋯/);
  assert.match(src('components/ui/Menu.tsx'), /aria-label=\{triggerLabel\}/);
});

test('EmptyState size="sm" and Field are wired', () => {
  assert.match(src('components/ui/EmptyState.tsx'), /data-size=\{size\}/);
  assert.match(src('styles/surface.module.css'), /\.empty\[data-size='sm'\]/);
  const f = src('components/ui/TypedInput.tsx');
  assert.match(f, /export function Field\(/);
  assert.match(f, /htmlFor=\{id\}/);
  assert.match(f, /'aria-describedby': describedBy/);
});

test('the inert filter / column hooks are documented', () => {
  const css = src('styles/surface.module.css');
  for (const hook of ['data-filter-bar', 'data-filter-dates', 'data-filter-end', 'data-col="date" | "id" | "num" | "name"']) {
    assert.ok(css.includes(hook), hook);
  }
});

test('no native dialog in src/components/ui', () => {
  const dir = new URL('../src/components/ui/', import.meta.url);
  const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f));
  assert.ok(files.length > 10);
  for (const f of files) {
    const s = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(s, /\b(?:window\.)?(?:confirm|alert|prompt)\(/, f);
  }
});
