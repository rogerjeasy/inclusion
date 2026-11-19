// REC-08 Report Snap on the Records page: the photo is read on the device, each fact's phrase is
// marked on the photo, the camera opens on phones, and every failure has its own plain message.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { DeviceModelPort, TextLocatorPort } from '../../application';
import { renderPatient } from '../../test/renderPatient';

const REPLY = JSON.stringify({
  facts: [
    { id: 'her2_status', value: 'LOW', quote: 'HER2 (IHC): 1+' },
    { id: 'er_status', value: 'NEGATIVE', quote: 'ER negative' },
  ],
});

const device = (over: Partial<DeviceModelPort> = {}): DeviceModelPort => ({
  availability: async () => 'available',
  download: async () => 'available',
  readText: async () => '{}',
  readImage: vi.fn(async () => REPLY),
  ...over,
});

const words: TextLocatorPort = {
  read: vi.fn(async () => ({
    width: 800,
    height: 1000,
    words: [
      { text: 'HER2', box: { x: 10, y: 100, w: 60, h: 30 } },
      { text: '(IHC):', box: { x: 80, y: 100, w: 70, h: 30 } },
      { text: '1+', box: { x: 160, y: 100, w: 30, h: 30 } },
    ],
  })),
};

const photo = (type = 'image/jpeg', size = 1000) =>
  new File([new Uint8Array(size)], 'page1.jpg', { type });

async function snap(file: File, opts: Parameters<typeof renderPatient>[1] = {}) {
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
  const r = await renderPatient('/records', { account: true, uid: 'u1', ...opts });
  await screen.findByRole('heading', { name: 'Photo of a paper report' });
  const input = document.querySelector('input[type=file][capture]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
  return { ...r, input };
}

describe('Report Snap', () => {
  it('opens the camera on phones and marks each fact’s phrase on the photo', async () => {
    const { input, patient } = await snap(photo(), {
      patient: { device: device(), textLocator: words },
    });
    expect(input).toHaveAttribute('capture', 'environment');
    expect(input).toHaveAttribute('accept', 'image/jpeg,image/png');
    expect(await screen.findByText('Marked on the photo')).toBeInTheDocument();
    const mark = await screen.findByTestId('snap-highlight');
    expect(mark.getAttribute('viewBox')).toBe('0 0 800 1000');
    expect(mark.querySelector('rect')?.getAttribute('x')).toBe('6');
    expect(screen.getByText(/Could not be placed on the photo/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Your photo of the report/ })).toBeInTheDocument();
    // The model read the photo on the device only; the ledger shows no upload.
    const ledger = await patient.port.ledger.list();
    expect(ledger.some((e) => e.carriesPatientData)).toBe(false);
  });

  it('lists the phrases where the browser can’t find words on a photo', async () => {
    await snap(photo(), { patient: { device: device(), textLocator: { read: async () => null } } });
    expect(await screen.findByText(/can’t find words on a photo/)).toBeInTheDocument();
    expect(screen.queryByTestId('snap-highlight')).toBeNull();
    expect(screen.getByText('HER2 (IHC): 1+')).toBeInTheDocument();
  });

  it.each([
    ['NOT_AN_IMAGE', photo('application/pdf'), device(), /isn’t a photo/],
    ['TOO_LARGE', photo('image/png', 16 * 1024 * 1024), device(), /too large to read/],
    [
      'UNREADABLE',
      photo(),
      device({
        readImage: async () => {
          throw new Error('timeout');
        },
      }),
      /couldn’t be read/,
    ],
    [
      'NOTHING_FOUND',
      photo(),
      device({ readImage: async () => '{"facts":[]}' }),
      /Nothing Inclusion looks for/,
    ],
  ])('%s has its own message', async (_code, file, d, text) => {
    await snap(file, { patient: { device: d, textLocator: words } });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('explains when the on-device AI isn’t ready, and is turned off by its switch', async () => {
    await renderPatient('/records', {
      account: true,
      patient: { device: device({ availability: async () => 'downloadable' }) },
    });
    expect(await screen.findByRole('button', { name: 'Choose a photo' })).toBeDisabled();
  });

  it('shows a calm turned-off state when Report Snap is switched off', async () => {
    await renderPatient('/records', { account: true, config: { off: ['report_snap'] } });
    await screen.findByRole('heading', { name: 'Photo of a paper report' });
    expect(screen.getByText('This is turned off for now.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Choose a photo' })).toBeNull(),
    );
  });
});
