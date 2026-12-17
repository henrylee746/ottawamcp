import * as z from 'zod/v4';

/** GTFS `wheelchair_boarding` (stops) and `wheelchair_accessible` (trips): 0 or blank unknown, 1 yes, 2 no. Stored as that number. */
export const WheelchairSchema = z.enum(['unknown', 'yes', 'no']);
export type Wheelchair = z.infer<typeof WheelchairSchema>;

export const wheelchairOf = (stored: number): Wheelchair => WheelchairSchema.options[stored] ?? 'unknown';

/** Anything but 1 or 2 is unknown. */
export function readWheelchair(cell: string): number {
  return cell === '1' || cell === '2' ? Number(cell) : 0;
}

/** One value for the platforms of a stop code: theirs when they all agree, otherwise unknown. */
export function sharedWheelchair(values: readonly number[]): number {
  return values.every((value) => value === values[0]) ? (values[0] ?? 0) : 0;
}
