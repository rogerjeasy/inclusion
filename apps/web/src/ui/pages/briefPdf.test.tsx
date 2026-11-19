// CARE-01 on the Brief page: the PDF opens the share sheet where the browser can share files, and
// is saved otherwise. It is made on the device; nothing goes to the network.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { BREAST_FACTS } from '../../test/fakeFacts';
import { renderPatient } from '../../test/renderPatient';

const nav = navigator as unknown as {
  share?: (d: ShareData) => Promise<void>;
  canShare?: (d: ShareData) => boolean;
};

describe('Brief as a PDF', () => {
  const created: Blob[] = [];
  beforeEach(() => {
    created.length = 0;
    URL.createObjectURL = vi.fn((b: Blob) => {
      created.push(b);
      return 'blob:brief';
    });
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    delete nav.share;
    delete nav.canShare;
  });

  it('shares the PDF file through the share sheet when the browser can', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>(async () => undefined);
    nav.share = share;
    nav.canShare = () => true;
    const { patient } = await renderPatient('/brief', { state: { facts: BREAST_FACTS } });
    const before = (await patient.port.ledger.list()).length;
    fireEvent.click(await screen.findByRole('button', { name: 'Share or save as PDF' }));
    await waitFor(() => expect(share).toHaveBeenCalled(), { timeout: 10_000 });
    const data = share.mock.calls[0]?.[0] as ShareData;
    expect(data.files?.[0]?.name).toBe('inclusion-oncologist-brief.pdf');
    expect(data.files?.[0]?.type).toBe('application/pdf');
    expect(await screen.findByText('Shared from this device.')).toBeInTheDocument();
    expect((await patient.port.ledger.list()).length).toBe(before);
  });

  it('saves the PDF where the browser cannot share files, and keeps Print', async () => {
    await renderPatient('/brief', { state: { facts: BREAST_FACTS } });
    expect(await screen.findByRole('button', { name: /Print/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Share or save as PDF' }));
    expect(
      await screen.findByText('Saved to this device as a PDF.', {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(created[0]?.type).toBe('application/pdf');
  });
});
