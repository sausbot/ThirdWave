import { fetchCoffeeShop } from './api.js';

const MESSAGE_TIMEOUT_MS = 3000;

/**
 * Wire up the search form: look up a coffee shop and show it in the result box.
 */
export function setupSearch({ form, input, loading, result }) {
  let hideTimer;

  function showResult(text, { autoHide = false } = {}) {
    clearTimeout(hideTimer);
    result.textContent = text.toLowerCase();
    result.classList.add('show');
    if (autoHide) {
      hideTimer = setTimeout(() => result.classList.remove('show'), MESSAGE_TIMEOUT_MS);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const city = input.value.trim();
    if (!city) {
      showResult('please enter a city', { autoHide: true });
      return;
    }

    loading.classList.add('active');
    result.classList.remove('show');

    try {
      const shop = await fetchCoffeeShop(city);
      showResult([shop.name, shop.address].filter(Boolean).join(', '));
    } catch (error) {
      showResult(error.message);
    } finally {
      loading.classList.remove('active');
    }
  });
}
