// Runs async jobs a few at a time. `front` jobs jump the line.
export function createQueue(limit, run) {
  const waiting = [];
  let active = 0;
  function pump() {
    while (active < limit && waiting.length) {
      const job = waiting.shift();
      active++;
      Promise.resolve().then(() => run(job)).catch(() => {}).finally(() => { active--; pump(); });
    }
  }
  return {
    add(job, front = false) {
      if (front) waiting.unshift(job); else waiting.push(job);
      pump();
    },
    get size() { return waiting.length; },
  };
}
