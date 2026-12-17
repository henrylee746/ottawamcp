'use client';

import { routeColour } from '../route-colour.ts';
import { useCopy } from './locale.tsx';

export function RouteBadge({ ride }: { ride: { mode: string; route: string } }) {
  const { copy } = useCopy();
  return (
    <span className="badge" style={{ backgroundColor: routeColour(ride) }}>
      <span aria-hidden="true">{ride.route}</span>
      <span className="visually-hidden">{ride.mode === 'o-train' ? copy.train(ride.route) : copy.bus(ride.route)}</span>
    </span>
  );
}
