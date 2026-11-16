import { fireEvent, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { fakeProgram } from '../../../test/fakePrograms';
import { renderPatient } from '../../../test/renderPatient';

const program = fakeProgram('NCT90000001', {
  burden: [{ item: 'NEW_BIOPSY', value: 'REQUIRED', span: 'A fresh tumor biopsy is required.' }],
});

function device(reply: string) {
  return {
    availability: vi.fn(async () => 'available' as const),
    download: vi.fn(async () => 'available' as const),
    readText: vi.fn(async () => reply),
    readImage: vi.fn(async () => reply),
  };
}

describe('Trial Q&A', () => {
  it('explains that it needs on-device AI when the browser has none', async () => {
    await renderPatient('/trials/NCT90000001', { programs: [program] });
    const qa = await screen.findByRole('region', { name: 'Ask about this study' });
    expect(within(qa).getByText(/needs the AI on this device/)).toBeInTheDocument();
    expect(within(qa).queryByRole('button', { name: 'Ask' })).not.toBeInTheDocument();
  });

  it('answers on the device and shows the sentences it used', async () => {
    const d = device('{"found":true,"answer":"Yes, a new biopsy is needed.","cites":["S5"]}');
    await renderPatient('/trials/NCT90000001', { programs: [program], patient: { device: d } });
    const qa = await screen.findByRole('region', { name: 'Ask about this study' });
    fireEvent.click(await within(qa).findByRole('button', { name: 'Do I need a new biopsy?' }));
    expect(await within(qa).findByText('Yes, a new biopsy is needed.')).toBeInTheDocument();
    expect(within(qa).getByText('A fresh tumor biopsy is required.')).toBeInTheDocument();
    // The prompt carries the public sentences and the question, and goes to the device port only.
    const [prompt] = d.readText.mock.calls[0] as unknown as [string];
    expect(prompt).toContain('QUESTION\nDo I need a new biopsy?');
  });

  it('fails closed when the model cites a sentence that does not exist', async () => {
    const d = device('{"found":true,"answer":"Yes.","cites":["S99"]}');
    await renderPatient('/trials/NCT90000001', { programs: [program], patient: { device: d } });
    const qa = await screen.findByRole('region', { name: 'Ask about this study' });
    fireEvent.change(await within(qa).findByLabelText('Your question'), {
      target: { value: 'Is it free?' },
    });
    fireEvent.click(within(qa).getByRole('button', { name: 'Ask' }));
    expect(await within(qa).findByText(/listing doesn’t answer that/)).toBeInTheDocument();
    expect(within(qa).queryByText('Yes.')).not.toBeInTheDocument();
  });
});
