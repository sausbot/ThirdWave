import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCoffeeFinder } from '../server/services/coffee.js';
import { createThrottledFetch } from '../server/services/throttle.js';

const json = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

const MELBOURNE = json([{ lat: '-37.8136', lon: '144.9631' }]);

const NOMINATIM_CAFES = json([
  {
    category: 'amenity',
    type: 'cafe',
    name: 'Naau Cafe',
    lat: '-37.81',
    lon: '144.96',
    address: { house_number: '276', road: 'Russell Street', suburb: 'Melbourne' },
  },
  { category: 'shop', type: 'coffee', name: 'Bean Shop', lat: '-37.8', lon: '144.9', address: {} },
]);

const PHOTON_CAFES = json({
  features: [
    {
      properties: { name: 'Cafe Azu', housenumber: '16', street: 'Equitable Place', city: 'Melbourne' },
      geometry: { coordinates: [144.9633, -37.816] },
    },
    { properties: {}, geometry: { coordinates: [144.9, -37.8] } },
  ],
});

const OVERPASS_CAFES = json({
  elements: [
    {
      type: 'node',
      lat: -37.81,
      lon: 144.96,
      tags: { name: 'Books n Bites Cafe', 'addr:housenumber': '222', 'addr:street': 'Pelham Street' },
    },
    { type: 'way', center: { lat: -37.82, lon: 144.97 }, tags: { name: 'Puzzle Coffee' } },
  ],
});

const EMPTY_NOMINATIM = json([]);
const EMPTY_PHOTON = json({ features: [] });
const A = 'https://a.example/api/interpreter';
const B = 'https://b.example/api/interpreter';

/**
 * Fake fetch for every free service. By default the cafe searches return
 * nothing, so each test only sets up the sources it cares about.
 * Pass an Error as a response to make that request throw.
 */
function fakeFetch({
  nominatim = EMPTY_NOMINATIM,
  photon = EMPTY_PHOTON,
  overpass = {},
  reverse = json({}),
} = {}) {
  return vi.fn(async (input) => {
    const url = new URL(input);
    const pick = (answer) => {
      if (answer instanceof Error) throw answer;
      return answer;
    };
    if (url.hostname === 'nominatim.openstreetmap.org') {
      if (url.pathname === '/reverse') return pick(reverse);
      return pick(url.searchParams.has('viewbox') ? nominatim : MELBOURNE);
    }
    if (url.hostname === 'photon.komoot.io') return pick(photon);
    if (overpass[url.href]) return pick(overpass[url.href]);
    throw new Error(`Unexpected URL ${url}`);
  });
}

function finder(fetchImpl, extra = {}) {
  return createCoffeeFinder({
    apiKey: '',
    radius: 2000,
    fetchImpl,
    overpassUrls: [A, B],
    nominatimIntervalMs: 0,
    ...extra,
  });
}

const callsTo = (fetchImpl, hostname) =>
  fetchImpl.mock.calls.filter(([url]) => new URL(url).hostname === hostname);

afterEach(() => vi.restoreAllMocks());

describe('free cafe search (no API key)', () => {
  it('uses OpenStreetMap when there is no API key', () => {
    expect(finder(fakeFetch()).provider).toBe('osm');
  });

  describe('Nominatim (first choice)', () => {
    it('returns cafes in a box around the city', async () => {
      const fetchImpl = fakeFetch({ nominatim: NOMINATIM_CAFES });

      const shop = await finder(fetchImpl, { random: () => 0.99 })('Melbourne');

      // The non-cafe result is filtered out, so only one choice remains.
      expect(shop).toEqual({ name: 'Naau Cafe', address: '276 Russell Street, Melbourne', lat: -37.81, lng: 144.96 });
      const searchUrl = new URL(callsTo(fetchImpl, 'nominatim.openstreetmap.org')[1][0]);
      expect(searchUrl.searchParams.get('bounded')).toBe('1');
      const [west, north, east, south] = searchUrl.searchParams.get('viewbox').split(',').map(Number);
      expect(west).toBeLessThan(144.9631);
      expect(east).toBeGreaterThan(144.9631);
      expect(north).toBeGreaterThan(-37.8136);
      expect(south).toBeLessThan(-37.8136);
      expect(callsTo(fetchImpl, 'photon.komoot.io')).toHaveLength(0);
    });
  });

  describe('Photon (second choice)', () => {
    it('is used when Nominatim fails', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const fetchImpl = fakeFetch({ nominatim: json({}, 503), photon: PHOTON_CAFES });

      const shop = await finder(fetchImpl, { random: () => 0.99 })('Melbourne');

      expect(shop).toEqual({ name: 'Cafe Azu', address: '16 Equitable Place, Melbourne', lat: -37.816, lng: 144.9633 });
    });

    it('is used when Nominatim finds nothing', async () => {
      const fetchImpl = fakeFetch({ photon: PHOTON_CAFES });

      const shop = await finder(fetchImpl)('Melbourne');

      expect(shop.name).toBe('Cafe Azu');
    });
  });

  describe('Overpass (last resort)', () => {
    it('returns a cafe with the address from its tags', async () => {
      const fetchImpl = fakeFetch({ overpass: { [A]: OVERPASS_CAFES } });

      const shop = await finder(fetchImpl, { random: () => 0 })('Melbourne');

      expect(shop).toEqual({ name: 'Books n Bites Cafe', address: '222 Pelham Street', lat: -37.81, lng: 144.96 });
      const [, init] = fetchImpl.mock.calls.find(([url]) => url === A);
      expect(init.body.get('data')).toContain('around:2000,-37.8136,144.9631');
    });

    it('falls back to the next server when one fails', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const fetchImpl = fakeFetch({ overpass: { [A]: new Error('timed out'), [B]: OVERPASS_CAFES } });

      const shop = await finder(fetchImpl, { random: () => 0 })('Melbourne');

      expect(shop.name).toBe('Books n Bites Cafe');
    });

    it('treats a timeout remark as a failure', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const fetchImpl = fakeFetch({
        overpass: { [A]: json({ elements: [], remark: 'runtime error: Query timed out' }), [B]: OVERPASS_CAFES },
      });

      const shop = await finder(fetchImpl, { random: () => 0 })('Melbourne');

      expect(shop.name).toBe('Books n Bites Cafe');
    });

    it('logs the message from an HTML error page', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const htmlError = {
        ok: true,
        status: 200,
        text: async () => '<p><strong style="color:#FF0000">Error</strong>: runtime error: database offline </p>',
      };
      const fetchImpl = fakeFetch({ overpass: { [A]: htmlError, [B]: OVERPASS_CAFES } });

      await finder(fetchImpl, { random: () => 0 })('Melbourne');

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('runtime error: database offline'));
    });
  });

  describe('addresses', () => {
    it('looks one up when the cafe has none', async () => {
      const fetchImpl = fakeFetch({
        overpass: { [A]: OVERPASS_CAFES },
        reverse: json({ address: { house_number: '5', road: 'Lygon Street', suburb: 'Carlton' } }),
      });

      const shop = await finder(fetchImpl, { random: () => 0.99 })('Melbourne');

      expect(shop).toEqual({ name: 'Puzzle Coffee', address: '5 Lygon Street, Carlton', lat: -37.82, lng: 144.97 });
    });

    it('still returns the cafe if the lookup fails', async () => {
      const fetchImpl = fakeFetch({ overpass: { [A]: OVERPASS_CAFES }, reverse: json({}, 500) });

      const shop = await finder(fetchImpl, { random: () => 0.99 })('Melbourne');

      expect(shop.name).toBe('Puzzle Coffee');
      expect(shop.address).toBeNull();
    });
  });

  it('says there is no coffee when every source answers with nothing', async () => {
    const fetchImpl = fakeFetch({ overpass: { [A]: json({ elements: [] }) } });

    await expect(finder(fetchImpl)('Melbourne')).rejects.toMatchObject({ status: 404 });
  });

  it('says the search is busy when every source fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchImpl = fakeFetch({
      nominatim: json({}, 503),
      photon: new Error('down'),
      overpass: { [A]: json({}, 504), [B]: new Error('down') },
    });

    await expect(finder(fetchImpl)('Melbourne')).rejects.toMatchObject({ status: 503 });
  });

  it('caches results per city', async () => {
    const fetchImpl = fakeFetch({ nominatim: NOMINATIM_CAFES });
    const find = finder(fetchImpl, { random: () => 0 });

    await find('Melbourne');
    await find('melbourne');

    expect(callsTo(fetchImpl, 'nominatim.openstreetmap.org')).toHaveLength(2); // 1 geocode + 1 search
  });
});

describe('createThrottledFetch', () => {
  it('spaces calls out by the interval', async () => {
    const times = [];
    const throttled = createThrottledFetch(async () => times.push(Date.now()), 50);

    await Promise.all([throttled(), throttled(), throttled()]);

    expect(times[1] - times[0]).toBeGreaterThanOrEqual(45);
    expect(times[2] - times[1]).toBeGreaterThanOrEqual(45);
  });
});
