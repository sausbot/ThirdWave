import { AppError } from '../errors.js';

// Free, keyless OpenStreetMap services. Each cafe search tries them in order
// and uses the first that returns results:
//   1. Nominatim - reliable, includes addresses, but max 40 results
//   2. Photon    - a second, independent search service
//   3. Overpass  - the most complete, but its public servers are often busy

const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';
const PHOTON_URL = 'https://photon.komoot.io/api/';

export const DEFAULT_OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const REQUEST_TIMEOUT_MS = 8000;
const USER_AGENT = 'ThirdWave';

/**
 * Find cafes near the given coordinates using free OpenStreetMap services.
 * Returns an array of `{ name, address, lat, lng }`; `address` may be null.
 *
 * `nominatimFetch` should be rate limited: Nominatim allows 1 request/second.
 */
export async function findNearbyCafesOsm(
  coords,
  { radius, fetchImpl = fetch, nominatimFetch = fetchImpl, overpassUrls = DEFAULT_OVERPASS_URLS },
) {
  const sources = [
    ['Nominatim', () => searchNominatim(coords, radius, nominatimFetch)],
    ['Photon', () => searchPhoton(coords, radius, fetchImpl)],
    ['Overpass', () => searchOverpass(coords, radius, fetchImpl, overpassUrls)],
  ];

  let anySourceAnswered = false;
  for (const [name, search] of sources) {
    try {
      const cafes = await search();
      anySourceAnswered = true;
      if (cafes.length > 0) return cafes;
    } catch (error) {
      console.warn(`${name} cafe search failed: ${error.message}`);
    }
  }

  if (anySourceAnswered) return [];
  throw new AppError('The cafe search is busy right now. Please try again in a moment.', 503);
}

/** A box around a point, `radius` metres in each direction. */
function boundingBox({ lat, lng }, radius) {
  const dLat = radius / 111_320;
  const dLng = radius / (111_320 * Math.cos((lat * Math.PI) / 180));
  return { west: lng - dLng, south: lat - dLat, east: lng + dLng, north: lat + dLat };
}

async function getJson(fetchImpl, url, init = {}) {
  const response = await fetchImpl(url, {
    ...init,
    headers: { 'User-Agent': USER_AGENT, ...init.headers },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

// --- Nominatim -------------------------------------------------------------

async function searchNominatim(coords, radius, fetchImpl) {
  const box = boundingBox(coords, radius);
  const url = new URL(NOMINATIM_SEARCH_URL);
  url.search = new URLSearchParams({
    q: 'cafe',
    format: 'jsonv2',
    addressdetails: '1',
    limit: '40',
    bounded: '1',
    viewbox: [box.west, box.north, box.east, box.south].join(','),
  });

  const results = await getJson(fetchImpl, url);
  if (!Array.isArray(results)) throw new Error('unexpected response');

  return results
    .filter((place) => place.category === 'amenity' && place.type === 'cafe' && place.name)
    .map((place) => ({
      name: place.name,
      address: formatNominatimAddress(place.address),
      lat: Number(place.lat),
      lng: Number(place.lon),
    }));
}

function formatNominatimAddress(address = {}) {
  const street = [address.house_number, address.road].filter(Boolean).join(' ');
  const area = address.suburb ?? address.city_district ?? address.town ?? address.city;
  const parts = [street, area].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/**
 * Get a short street address for a point via Nominatim reverse geocoding.
 * Returns null on any failure: an address is nice to have, not essential.
 */
export async function reverseGeocode({ lat, lng }, { fetchImpl = fetch } = {}) {
  try {
    const url = new URL(NOMINATIM_REVERSE_URL);
    url.search = new URLSearchParams({ lat: String(lat), lon: String(lng), format: 'json', zoom: '18' });
    const { address } = await getJson(fetchImpl, url);
    return formatNominatimAddress(address);
  } catch {
    return null;
  }
}

// --- Photon ----------------------------------------------------------------

async function searchPhoton(coords, radius, fetchImpl) {
  const box = boundingBox(coords, radius);
  const url = new URL(PHOTON_URL);
  url.search = new URLSearchParams({
    q: 'cafe',
    osm_tag: 'amenity:cafe',
    bbox: [box.west, box.south, box.east, box.north].join(','),
    limit: '50',
  });

  const data = await getJson(fetchImpl, url);
  if (!Array.isArray(data.features)) throw new Error('unexpected response');

  return data.features
    .filter((feature) => feature.properties?.name)
    .map(({ properties: p, geometry }) => {
      const street = [p.housenumber, p.street].filter(Boolean).join(' ');
      const parts = [street, p.district ?? p.city].filter(Boolean);
      return {
        name: p.name,
        address: parts.length ? parts.join(', ') : null,
        lat: geometry.coordinates[1],
        lng: geometry.coordinates[0],
      };
    });
}

// --- Overpass --------------------------------------------------------------

async function searchOverpass({ lat, lng }, radius, fetchImpl, endpoints) {
  const query = `[out:json][timeout:15];nwr["amenity"="cafe"]["name"](around:${radius},${lat},${lng});out center tags 300;`;

  for (const endpoint of endpoints) {
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'User-Agent': USER_AGENT,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        // Overpass reports some errors as an HTML page; pull out the message.
        const message = text.match(/Error<\/strong>:\s*([^<]*)/)?.[1]?.trim();
        throw new Error(message ?? 'response was not JSON');
      }
      // Overpass reports server-side timeouts as a 200 with a "remark".
      if (data.remark && /error|timed out/i.test(data.remark)) {
        throw new Error(data.remark);
      }
      return (data.elements ?? []).map(overpassToCafe);
    } catch (error) {
      console.warn(`Overpass server ${endpoint} failed: ${error.message}`);
    }
  }

  throw new Error('all Overpass servers failed');
}

function overpassToCafe(element) {
  const tags = element.tags ?? {};
  // Nodes have lat/lon directly; ways and relations get a "center".
  const point = element.center ?? element;
  const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
  const parts = [street, tags['addr:suburb'] ?? tags['addr:city']].filter(Boolean);
  return {
    name: tags.name,
    address: parts.length ? parts.join(', ') : null,
    lat: point.lat,
    lng: point.lon,
  };
}
