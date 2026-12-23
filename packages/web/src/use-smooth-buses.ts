import { useEffect, useState } from 'react';
import { readSmoothBuses, writeSmoothBuses } from './map-layers.ts';

/** The rider's choice of smooth bus movement, which every map shares, and what turns it on or off. */
export function useSmoothBuses(): [smooth: boolean, toggle: () => void] {
  const [smooth, setSmooth] = useState(false);
  // Read after the first render, because the server does not know what this device chose.
  useEffect(() => setSmooth(readSmoothBuses()), []);
  function toggle() {
    setSmooth(!smooth);
    writeSmoothBuses(!smooth);
  }
  return [smooth, toggle];
}
