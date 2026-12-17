import * as z from 'zod/v4';

export const StopCodeSchema = z
  .string()
  .regex(/^\d{4}$/, 'A stop code is the 4-digit number posted at the stop, e.g. "3009".')
  .brand<'StopCode'>();

export type StopCode = z.infer<typeof StopCodeSchema>;

export function isStopCode(value: string): value is StopCode {
  return StopCodeSchema.safeParse(value).success;
}
