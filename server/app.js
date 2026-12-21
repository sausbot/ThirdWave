import express from 'express';
import { AppError } from './errors.js';

/**
 * Create the Express app.
 * @param {object} options
 * @param {(city: string) => Promise<{name: string, address: string}>} options.findCoffeeShop
 * @param {string} [options.staticDir] Folder with the built frontend to serve.
 */
export function createApp({ findCoffeeShop, staticDir }) {
  const app = express();

  app.get('/api/health', (req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/coffee', async (req, res) => {
    const city = String(req.query.city ?? '').trim();
    if (!city) {
      throw new AppError('Please enter a city.', 400);
    }
    const shop = await findCoffeeShop(city);
    res.json({ shop });
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  if (staticDir) {
    app.use(express.static(staticDir));
  }

  // Express 5 forwards errors thrown in async handlers to here.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}
