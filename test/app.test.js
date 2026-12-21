import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.js';
import { AppError } from '../server/errors.js';

describe('GET /api/coffee', () => {
  it('returns the shop found for the city', async () => {
    const findCoffeeShop = vi.fn().mockResolvedValue({ name: 'Test Cafe', address: '123 Test St' });
    const app = createApp({ findCoffeeShop });

    const res = await request(app).get('/api/coffee').query({ city: ' New York ' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ shop: { name: 'Test Cafe', address: '123 Test St' } });
    expect(findCoffeeShop).toHaveBeenCalledWith('New York');
  });

  it('rejects an empty city', async () => {
    const findCoffeeShop = vi.fn();
    const app = createApp({ findCoffeeShop });

    const res = await request(app).get('/api/coffee').query({ city: '' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/enter a city/i);
    expect(findCoffeeShop).not.toHaveBeenCalled();
  });

  it('passes user-facing errors through', async () => {
    const app = createApp({
      findCoffeeShop: () => Promise.reject(new AppError('No coffee found', 404)),
    });

    const res = await request(app).get('/api/coffee').query({ city: 'Nowhere' });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'No coffee found' });
  });

  it('hides unexpected errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createApp({
      findCoffeeShop: () => Promise.reject(new Error('secret internals')),
    });

    const res = await request(app).get('/api/coffee').query({ city: 'Paris' });

    expect(res.status).toBe(500);
    expect(res.body.error).not.toMatch(/secret/);
  });
});

it('returns 404 JSON for unknown API routes', async () => {
  const res = await request(createApp({ findCoffeeShop: vi.fn() })).get('/api/nope');
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: 'Not found' });
});
