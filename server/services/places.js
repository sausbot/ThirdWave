import { AppError } from '../errors.js';

const NEARBY_SEARCH_URL = 'https://maps.googleapis.com/maps/api/place/nearbysearch/json';

/**
 * Find coffee shops near the given coordinates with the Google Places API.
 * Returns an array of `{ name, address, lat, lng }`.
 */
export async function findNearbyCoffeeShops({ lat, lng }, { apiKey, radius, fetchImpl = fetch }) {
  const url = new URL(NEARBY_SEARCH_URL);
  url.search = new URLSearchParams({
    location: `${lat},${lng}`,
    radius: String(radius),
    keyword: 'coffee shop',
    key: apiKey,
  });

  const response = await fetchImpl(url);
  if (!response.ok) {
    console.error(`Google Places returned HTTP ${response.status}`);
    throw new AppError('Failed to fetch coffee shops. Please try again later.', 502);
  }

  const data = await response.json();
  if (data.status === 'ZERO_RESULTS') return [];
  if (data.status !== 'OK') {
    console.error(`Google Places returned ${data.status}: ${data.error_message ?? ''}`);
    throw new AppError('Failed to fetch coffee shops. Please try again later.', 502);
  }

  return data.results.map((place) => ({
    name: place.name,
    address: place.vicinity ?? null,
    lat: place.geometry?.location?.lat,
    lng: place.geometry?.location?.lng,
  }));
}
