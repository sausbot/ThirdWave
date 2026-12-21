/**
 * Ask the server for a random coffee shop in `city`.
 * Resolves to `{ name, address, lat, lng }` (address may be null) or throws an Error with a user-facing message.
 */
export async function fetchCoffeeShop(city) {
  const response = await fetch(`/api/coffee?city=${encodeURIComponent(city)}`);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error ?? `Request failed (${response.status})`);
  }
  return body.shop;
}
