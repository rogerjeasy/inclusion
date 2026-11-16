import { fireEvent, screen } from '@testing-library/react';
import { renderPatient } from '../../test/renderPatient';

describe('Browse every trial', () => {
  it('lists every trial without any records', async () => {
    await renderPatient('/browse');
    expect(await screen.findByText('Trials found: 3')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toContain(
      'Study of a vaccine',
    );
    // Distance needs a ZIP code: the filter is off and the page says how to turn it on.
    expect(screen.getByLabelText('Distance')).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Add your ZIP code' })).toBeInTheDocument();
  });

  it('filters by cancer type, search and burden, and clears the filters', async () => {
    await renderPatient('/browse');
    fireEvent.change(await screen.findByLabelText('Cancer type'), { target: { value: 'NSCLC' } });
    expect(screen.getByText('Trials found: 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('Trials found: 3')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'infusion' } });
    expect(screen.getByText('Trials found: 1')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: '' } });
    fireEvent.click(screen.getByLabelText('No placebo (as stated)'));
    expect(screen.getByText('Trials found: 2')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Study of an infusion after two prior treatments' }),
    ).not.toBeInTheDocument();
  });

  it('says so when nothing fits', async () => {
    await renderPatient('/browse?q=zzzz');
    expect(await screen.findByText(/No trial fits these filters/)).toBeInTheDocument();
  });

  it('filters by distance once a ZIP code is set', async () => {
    await renderPatient('/browse?within=50', {
      state: { travel: { zip: '02115', radiusKm: 100, lat: 42.34, lon: -71.1 } },
    });
    // Every fake trial recruits only in Columbus, Ohio: far from Boston.
    expect(await screen.findByText('Trials found: 0')).toBeInTheDocument();
  });
});
