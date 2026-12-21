import { AppError } from '../errors.js';
import { geocodeCity } from './geocode.js';
import { findNearbyCafesOsm, reverseGeocode } from './osm.js';
import { findNearbyCoffeeShops } from './places.js';
import { createThrottledFetch } from './throttle.js';

const CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Build a function that picks a random coffee shop in a city.
 *
 * Uses Google Places when `apiKey` is set, otherwise free OpenStreetMap data.
 * Search results are cached per city for a few minutes, so repeat searches
 * ("give me another one") don't hit the upstream services again.
 * Requests to Nominatim are spaced `nominatimIntervalMs` apart, per its usage policy.
 * `fetchImpl`, `random`, `now` and the other options can be swapped out in tests.
 */
export function createCoffeeFinder({
  apiKey,
  radius,
  fetchImpl = fetch,
  random = Math.random,
  now = Date.now,
  overpassUrls,
  nominatimIntervalMs = 1000,
}) {
  const provider = apiKey ? 'google' : 'osm';
  const cache = new Map();
  const nominatimFetch = createThrottledFetch(fetchImpl, nominatimIntervalMs);

  async function searchCity(city) {
    const coords = await geocodeCity(city, { fetchImpl: nominatimFetch });
    if (!coords) {
      throw new AppError('Could not find the specified city. Please try another.', 404);
    }
    return provider === 'google'
      ? findNearbyCoffeeShops(coords, { apiKey, radius, fetchImpl })
      : findNearbyCafesOsm(coords, { radius, fetchImpl, nominatimFetch, overpassUrls });
  }

  async function getShops(city) {
    const key = city.toLowerCase();
    const cached = cache.get(key);
    if (cached && now() - cached.time < CACHE_TTL_MS) return cached.shops;

    const shops = await searchCity(city);
    cache.set(key, { shops, time: now() });
    return shops;
  }

  async function findRandomCoffeeShop(city) {
    const shops = await getShops(city);
    if (shops.length === 0) {
      throw new AppError('No coffee found, try a different city!', 404);
    }

    const shop = shops[Math.floor(random() * shops.length)];
    if (shop.address || shop.lat == null) return shop;

    // Many OSM cafes have no address tags; look one up for just this cafe.
    const address = await reverseGeocode(shop, { fetchImpl: nominatimFetch });
    return { ...shop, address };
  }

  findRandomCoffeeShop.provider = provider;
  return findRandomCoffeeShop;
}
