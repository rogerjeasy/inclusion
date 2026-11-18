import { render, screen, within } from '@testing-library/react';
import { PreferencesProvider, type ReportCard as Card } from '../../../application';
import { fakePreferences } from '../../../test/fakePreferences';
import { ReportCard } from './ReportCard';

const card: Card = {
  generatedAt: '2026-11-17T10:00:00.000Z',
  benchmark: 'judge-e3-v1',
  benchmarkSize: 120,
  rows: [
    {
      backend: 'gemini-nano-web',
      model: 'Gemini Nano',
      status: 'measured',
      agreement: 0.9,
      unsafeErrorRate: 0.01,
      unknownRate: 0.12,
      n: 120,
      measuredAt: '2026-11-17T10:00:00.000Z',
    },
    { backend: 'cloud-judge', model: 'gemini-3.5-flash-lite', status: 'not-measured' },
  ],
};

const show = (c: Card | null) =>
  render(
    <PreferencesProvider preferences={fakePreferences().port}>
      <ReportCard card={c} />
    </PreferencesProvider>,
  );

describe('Model Report Card', () => {
  it('shows numbers only for measured rows, and marks this browser’s model', () => {
    show(card);
    expect(screen.getByText('Test set: judge-e3-v1, 120 questions.')).toBeInTheDocument();
    const nano = screen.getByRole('row', { name: /Gemini Nano in Chrome/ });
    expect(within(nano).getByText('90%')).toBeInTheDocument();
    expect(within(nano).getByText('1%')).toBeInTheDocument();
    expect(within(nano).getByText('This browser')).toBeInTheDocument();
    const cloud = screen.getByRole('row', { name: /Private cloud backup/ });
    expect(within(cloud).getByText('Not measured yet')).toBeInTheDocument();
    expect(within(cloud).queryByText(/%/)).toBeNull();
  });

  it('says when nothing is published', () => {
    show(null);
    expect(screen.getByText('No results have been published yet.')).toBeInTheDocument();
  });
});
