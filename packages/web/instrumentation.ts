/** Next.js waits for this before it answers requests, so the plan starts afterwards and nothing here waits for it. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'production') return;
  const { planOneTrip } = await import('./src/tools/warm-up.ts');
  setTimeout(() => void planOneTrip(), 0);
}
