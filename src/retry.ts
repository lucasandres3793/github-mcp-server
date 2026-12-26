import { isRateLimit, statusOf } from "./errors.js";

type RetryOptions = {
  delays?: number[];
  sleep?: (ms: number) => Promise<void>;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Reintenta solo ante un 403 por rate limit, esperando 1, 2 y 4 segundos.
// Es seguro también al crear: con ese 403, GitHub rechazó el pedido y no hizo nada.
export async function withRetry<T>(
  operation: () => Promise<T>,
  { delays = [1000, 2000, 4000], sleep = wait }: RetryOptions = {},
): Promise<T> {
  for (const [i, delay] of delays.entries()) {
    try {
      return await operation();
    } catch (error) {
      if (statusOf(error) !== 403 || !isRateLimit(error)) throw error;
      console.error(`[mcp] Rate limit: reintento ${i + 1} de ${delays.length} en ${delay} ms`);
      await sleep(delay);
    }
  }
  return operation(); // Último intento: si falla, el error sigue su camino
}
