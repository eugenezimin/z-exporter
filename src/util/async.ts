// Small helpers that keep asynchronous steps from waiting forever.

/** Rejects with `message` when `promise` hasn't settled within `ms` milliseconds. */
export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Checks `condition` every `intervalMs` until it holds, rejecting with `message` after `timeoutMs`. */
export async function waitUntil(
  condition: () => Promise<boolean>,
  { intervalMs, timeoutMs, message }: { intervalMs: number; timeoutMs: number; message: string },
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() >= deadline) throw new Error(message);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
