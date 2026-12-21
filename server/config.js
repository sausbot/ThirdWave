import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT) || 3000,
  // Optional. Without it, cafes come from OpenStreetMap (free, no key needed).
  googleApiKey: process.env.GOOGLE_API_KEY ?? '',
  // Optional comma-separated list of Overpass servers to use instead of the defaults.
  overpassUrls: process.env.OVERPASS_URLS?.split(',').map((url) => url.trim()).filter(Boolean),
  // Search radius around the city centre, in metres.
  searchRadius: 2000,
};
