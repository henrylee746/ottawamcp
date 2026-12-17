const LINES: Partial<Record<string, string>> = { '1': '#D30F1D', '2': '#508128', '4': '#0980A5' };
export const BUS_BLUE = '#0057B8';

export function routeColour(ride: { mode: string; route: string }): string {
  return (ride.mode === 'o-train' ? LINES[ride.route] : undefined) ?? BUS_BLUE;
}
