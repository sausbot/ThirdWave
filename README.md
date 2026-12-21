# ThirdWave

ThirdWave helps you find a coffee shop in any city. Type a city and it picks a random cafe nearby.

It works out of the box with free [OpenStreetMap](https://www.openstreetmap.org) data, so no API key is needed. If you set a Google Places API key, it uses Google instead for more complete results.

## Demo

![ThirdWave Demo](demo.gif)

## Project structure

```
client/                 Frontend (built with Vite)
  index.html
  public/badges/        Draggable SVG badges
  src/
    main.js             Entry point
    search.js           Search form behaviour
    api.js              Calls the backend
    badges.js           Drag-and-drop for the badges
    styles.css
server/                 Backend (Express)
  index.js              Starts the server
  app.js                Routes and error handling
  config.js             Settings from environment variables
  services/
    geocode.js          City name -> coordinates (Nominatim)
    osm.js              Coordinates -> cafes (free OpenStreetMap services)
    throttle.js         Keeps Nominatim requests 1 second apart
    places.js           Coordinates -> cafes (Google Places, if a key is set)
    coffee.js           Picks a source, caches results, chooses one at random
test/                   Tests (Vitest + supertest)
```

The browser only ever talks to `/api/coffee`, so any API key stays on the server.

## Where the cafes come from

| | OpenStreetMap (default) | Google Places (optional) |
|---|---|---|
| Setup | Nothing | Set `GOOGLE_API_KEY` |
| Cost | Free | Google's pricing, with billing enabled |
| Coverage | Good in cities, thinner elsewhere; not every cafe has an address | Very complete |

Without a key, the app tries three free OpenStreetMap services in turn and uses the first that finds cafes:

1. [Nominatim](https://nominatim.org): fast and reliable, includes addresses, up to 40 cafes per city.
2. [Photon](https://photon.komoot.io): an independent backup.
3. [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API): the most complete, but its public servers are often busy. To use different servers (for example your own), set `OVERPASS_URLS` to a comma-separated list.

Each city's results are cached for 10 minutes. These services are run for free by volunteers, so please be gentle: Nominatim allows at most [1 request per second](https://operations.osmfoundation.org/policies/nominatim/), and the app spaces out its requests to stay within that.

## Getting started

You need Node.js 18.18 or newer (20+ recommended).

```bash
npm install
npm run dev
```

Open http://localhost:5173. The Vite dev server reloads the page when you change files and forwards `/api` calls to the Express server on port 3000.

To change settings (like adding a Google key), copy `.env.example` to `.env` and edit it.

## Scripts

| Command         | What it does                                          |
| --------------- | ----------------------------------------------------- |
| `npm run dev`   | Run the frontend and backend in development mode      |
| `npm run build` | Build the frontend into `dist/`                       |
| `npm start`     | Run the production server (serves `dist/` and the API) |
| `npm test`      | Run the tests                                         |
| `npm run lint`  | Lint the code with ESLint                             |

## API

`GET /api/coffee?city=<name>`

- `200` → `{ "shop": { "name": "...", "address": "..." | null, "lat": 0, "lng": 0 } }`
- `400` / `404` / `502` / `503` → `{ "error": "message to show the user" }`

## Run with Docker

```bash
docker compose up --build
# or, to use Google: GOOGLE_API_KEY=your_key docker compose up --build
```

Then open http://localhost:3000. To run the tests in Docker:

```bash
docker compose run --rm test
```
