'use client';

import { routeColour } from '../route-colour.ts';
import { useCopy } from './locale.tsx';

export function RouteBadge({ ride }: { ride: { mode: string; route: string; agency?: string } }) {
  const { copy } = useCopy();
  const sto = ride.agency === 'sto';
  return (
    <span className="badge" style={{ backgroundColor: routeColour(ride) }}>
      <span aria-hidden="true">{sto ? `STO ${ride.route}` : ride.route}</span>
      <span className="visually-hidden">
        {ride.mode === 'o-train' ? copy.train(ride.route) : sto ? copy.stoBus(ride.route) : copy.bus(ride.route)}
      </span>
    </span>
  );
}
