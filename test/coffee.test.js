import { describe, expect, it, vi } from 'vitest';
import { createCoffeeFinder } from '../server/services/coffee.js';

const json = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

/** A fake fetch that answers Nominatim and Google Places with canned data. */
function fakeFetch({ geocode, places }) {
  return vi.fn(async (url) => {
    const { hostname } = new URL(url);
    if (hostname === 'nominatim.openstreetmap.org') return geocode;
    if (hostname === 'maps.googleapis.com') return places;
    throw new Error(`Unexpected URL ${url}`);
  });
}

const NYC = json([{ lat: '40.7128', lon: '-74.0060' }]);

describe('createCoffeeFinder', () => {
  it('picks a shop from the Places results', async () => {
    const fetchImpl = fakeFetch({
      geocode: NYC,
      places: json({
        status: 'OK',
        results: [
          { name: 'First Cafe', vicinity: '1 First St' },
          { name: 'Test Cafe', vicinity: '123 Test St' },
        ],
      }),
    });
    const find = createCoffeeFinder({ apiKey: 'k', radius: 2000, fetchImpl, random: () => 0.9 });

    await expect(find('New York')).resolves.toEqual({ name: 'Test Cafe', address: '123 Test St' });

    const placesUrl = new URL(fetchImpl.mock.calls[1][0]);
    expect(placesUrl.searchParams.get('location')).toBe('40.7128,-74.006');
    expect(placesUrl.searchParams.get('radius')).toBe('2000');
    expect(placesUrl.searchParams.get('key')).toBe('k');
  });

  it('reports an unknown city', async () => {
    const fetchImpl = fakeFetch({ geocode: json([]) });
    const find = createCoffeeFinder({ apiKey: 'k', radius: 2000, fetchImpl });

    await expect(find('Atlantis')).rejects.toMatchObject({ status: 404, message: expect.stringMatching(/could not find/i) });
  });

  it('reports when there is no coffee', async () => {
    const fetchImpl = fakeFetch({ geocode: NYC, places: json({ status: 'ZERO_RESULTS', results: [] }) });
    const find = createCoffeeFinder({ apiKey: 'k', radius: 2000, fetchImpl });

    await expect(find('New York')).rejects.toMatchObject({ status: 404, message: expect.stringMatching(/no coffee/i) });
  });

  it('reports a Places API failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = fakeFetch({ geocode: NYC, places: json({ status: 'REQUEST_DENIED', results: [] }) });
    const find = createCoffeeFinder({ apiKey: 'bad', radius: 2000, fetchImpl });

    await expect(find('New York')).rejects.toMatchObject({ status: 502 });
  });
});
