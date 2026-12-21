import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { config } from './config.js';
import { createCoffeeFinder } from './services/coffee.js';

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const findCoffeeShop = createCoffeeFinder({
  apiKey: config.googleApiKey,
  radius: config.searchRadius,
  overpassUrls: config.overpassUrls,
});

const app = createApp({
  findCoffeeShop,
  staticDir: path.join(rootDir, 'dist'),
});

app.listen(config.port, () => {
  const source = findCoffeeShop.provider === 'google' ? 'Google Places' : 'OpenStreetMap';
  console.log(`ThirdWave server listening on http://localhost:${config.port} (cafes from ${source})`);
});
