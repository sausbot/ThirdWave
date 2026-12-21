import { AppError } from '../errors.js';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

/**
 * Look up a city's coordinates with OpenStreetMap's Nominatim service.
 * Returns `{ lat, lng }`, or `null` if the city was not found.
 */
export async function geocodeCity(city, { fetchImpl = fetch } = {}) {
  const url = new URL(NOMINATIM_URL);
  url.search = new URLSearchParams({ q: city, format: 'json', limit: '1' });

  const response = await fetchImpl(url, {
    headers: { 'User-Agent': 'ThirdWave' },
  });
  if (!response.ok) {
    console.error(`Geocoding failed with status ${response.status}`);
    throw new AppError('Could not look up that city right now. Please try again later.', 502);
  }

  const results = await response.json();
  if (!Array.isArray(results) || results.length === 0) return null;

  return { lat: Number(results[0].lat), lng: Number(results[0].lon) };
}
