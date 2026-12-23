/** How far a reading may be from the clock in use. The `Date` header drops up to a second, so closer readings say nothing. */
const TOLERANCE_MS = 1000;

/** The server's clock minus this device's. */
let offsetMs = 0;

/** What the server's clock reads when this device's reads `deviceMs`, in milliseconds. */
export function serverNow(deviceMs = Date.now()): number {
  return deviceMs + offsetMs;
}

/** Takes the `Date` header of a reply that has just arrived. */
export function noteServerDate(header: string | null): void {
  const sentMs = Date.parse(header ?? '') + 500;
  const measured = sentMs - Date.now();
  if (Math.abs(measured - offsetMs) > TOLERANCE_MS) offsetMs = measured;
}
