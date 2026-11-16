import { fireEvent, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { PATIENT_KEY, type PatientState } from '../../application';
import { setFact } from '../../records/facts';
import { renderPatient } from '../../test/renderPatient';

const AT = '2026-11-15T10:00:00Z';

async function saved(patient: Awaited<ReturnType<typeof renderPatient>>['patient']) {
  return (await patient.port.openVault('demo-1').get(PATIENT_KEY)) as PatientState;
}

describe('Guided Fact Interview', () => {
  it('asks one question at a time, saves a picked answer as confirmed, and allows skipping', async () => {
    const { patient } = await renderPatient('/interview');
    expect(
      await screen.findByRole('heading', { name: 'What kind of cancer do you have?' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Question 1 of/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'BREAST' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and go on' }));
    expect(await screen.findByRole('heading', { name: 'How old are you?' })).toBeInTheDocument();
    await waitFor(async () =>
      expect((await saved(patient)).facts.primary_cancer).toMatchObject({
        value: 'BREAST',
        status: 'CONFIRMED',
        source: { document: 'INTAKE' },
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'I don’t know' }));
    expect(
      await screen.findByRole('heading', { name: /sex were you assigned/ }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Previous question/ }));
    expect(await screen.findByRole('heading', { name: 'How old are you?' })).toBeInTheDocument();
  });

  it('skips facts already confirmed, and asks breast markers for breast cancer', async () => {
    const facts = setFact({}, 'primary_cancer', { value: 'BREAST' }, 'PATIENT', AT);
    await renderPatient('/interview', { state: { facts } });
    expect(await screen.findByRole('heading', { name: 'How old are you?' })).toBeInTheDocument();
    // Answer nothing more: walk to the end by skipping, and check a breast marker was asked.
    const seen: string[] = [];
    for (let i = 0; i < 30; i++) {
      const h = screen.queryByRole('heading', { level: 2 });
      if (!h || /every question/.test(h.textContent ?? '')) break;
      seen.push(h.textContent ?? '');
      const skip = screen.getAllByRole('button', { name: 'I don’t know' })[0] as HTMLElement;
      fireEvent.click(skip);
      await screen.findByRole('heading', { level: 2 });
    }
    expect(seen).toContain('What is the HER2 result?');
    expect(seen).not.toContain('Does the cancer have an EGFR mutation?');
    expect(await screen.findByText('That’s every question. Thank you.')).toBeInTheDocument();
  });

  it('offers plain-language choices for ECOG', async () => {
    const facts = setFact({}, 'primary_cancer', { value: 'NSCLC' }, 'PATIENT', AT);
    const { patient } = await renderPatient('/interview', { state: { facts } });
    for (let i = 0; i < 30; i++) {
      const h = await screen.findByRole('heading', { level: 2 });
      if (h.textContent === 'Which sentence fits your daily life best?') break;
      fireEvent.click(screen.getAllByRole('button', { name: 'I don’t know' })[0] as HTMLElement);
    }
    fireEvent.click(screen.getByLabelText(/I can do light work/));
    fireEvent.click(screen.getByRole('button', { name: 'Save and go on' }));
    await waitFor(async () =>
      expect((await saved(patient)).facts.ecog).toMatchObject({
        value: 1,
        observedAt: '2026-11-15',
      }),
    );
  });

  it('reads an answer in the person’s own words on the device, and saves it only once confirmed', async () => {
    const readText = vi.fn(async () => '{"value":"BREAST","quote":"breast cancer"}');
    const { patient } = await renderPatient('/interview', {
      patient: {
        device: {
          availability: vi.fn(async () => 'available' as const),
          download: vi.fn(async () => 'available' as const),
          readText,
          readImage: vi.fn(async () => ''),
        },
      },
    });
    fireEvent.change(await screen.findByLabelText('Or answer in your own words'), {
      target: { value: 'I was told I have breast cancer last year' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read my answer' }));
    expect(await screen.findByText('We understood: Breast cancer')).toBeInTheDocument();
    expect((await saved(patient)).facts.primary_cancer).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, that’s right' }));
    expect(await screen.findByRole('heading', { name: 'How old are you?' })).toBeInTheDocument();
    await waitFor(async () =>
      expect((await saved(patient)).facts.primary_cancer?.source.quote).toBe('breast cancer'),
    );
  });

  it('fails closed when the model quotes words the person never wrote', async () => {
    await renderPatient('/interview', {
      patient: {
        device: {
          availability: vi.fn(async () => 'available' as const),
          download: vi.fn(async () => 'available' as const),
          readText: vi.fn(async () => '{"value":"NSCLC","quote":"lung cancer"}'),
          readImage: vi.fn(async () => ''),
        },
      },
    });
    fireEvent.change(await screen.findByLabelText('Or answer in your own words'), {
      target: { value: 'not sure, something in my chest' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read my answer' }));
    expect(await screen.findByText(/couldn’t find a clear answer/)).toBeInTheDocument();
  });
});
