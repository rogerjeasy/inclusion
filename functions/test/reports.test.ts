import { describe, expect, it } from 'vitest';
import { checkReportInput, isOpenReport, planReport } from '../src/reports/decide.js';

describe('checkReportInput', () => {
  it('accepts a report ID, an action and an optional note', () => {
    expect(checkReportInput({ id: 'aB3', action: 'DISMISS', note: '  duplicate  ' })).toEqual({
      ok: true,
      input: { id: 'aB3', action: 'DISMISS', note: 'duplicate' },
    });
    expect(checkReportInput({ id: 'aB3', action: 'REVIEW', note: ' ' })).toEqual({
      ok: true,
      input: { id: 'aB3', action: 'REVIEW' },
    });
  });

  it('rejects anything else', () => {
    for (const bad of [
      null,
      { id: 'a/b', action: 'REVIEW' },
      { id: 'a', action: 'PUBLISH' },
      { id: 'a', action: 'REVIEW', note: 'x'.repeat(501) },
      { id: 'a', action: 'REVIEW', program: {} },
    ]) {
      expect(checkReportInput(bad)).toEqual({ ok: false });
    }
  });
});

describe('planReport', () => {
  const open = {};
  const published = { status: 'PUBLISHED' };

  it('opens a review of a published trial, reusing an open review item', () => {
    expect(planReport('REVIEW', open, published, false)).toEqual({
      kind: 'REVIEW',
      createItem: true,
    });
    expect(planReport('REVIEW', open, published, true)).toEqual({
      kind: 'REVIEW',
      createItem: false,
    });
  });

  it('closes a report as resolved or dismissed', () => {
    expect(planReport('RESOLVE', open, undefined, false)).toEqual({
      kind: 'CLOSE',
      status: 'RESOLVED',
    });
    expect(planReport('DISMISS', { status: 'OPEN' }, published, false)).toEqual({
      kind: 'CLOSE',
      status: 'DISMISSED',
    });
  });

  it('refuses a decided or missing report, and a review of a trial that is not published', () => {
    expect(planReport('RESOLVE', { status: 'DISMISSED' }, published, false)).toEqual({
      kind: 'GONE',
    });
    expect(planReport('REVIEW', undefined, published, false)).toEqual({ kind: 'GONE' });
    expect(planReport('REVIEW', open, { status: 'WITHDRAWN' }, false)).toEqual({
      kind: 'NOT_PUBLISHED',
    });
    expect(isOpenReport(undefined)).toBe(true);
    expect(isOpenReport('IN_REVIEW')).toBe(false);
  });
});
