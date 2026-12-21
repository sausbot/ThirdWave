const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Wrap a fetch function so calls start at least `intervalMs` apart.
 * Used for Nominatim, whose usage policy allows at most 1 request per second.
 * Calls queue up in order; each waits for the previous one to have started.
 */
export function createThrottledFetch(fetchImpl, intervalMs) {
  let queue = Promise.resolve();
  let lastStart = -Infinity;

  return function throttledFetch(...args) {
    const myTurn = queue.then(async () => {
      const wait = lastStart + intervalMs - Date.now();
      if (wait > 0) await sleep(wait);
      lastStart = Date.now();
    });
    queue = myTurn;
    return myTurn.then(() => fetchImpl(...args));
  };
}
