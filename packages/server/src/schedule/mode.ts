import * as z from 'zod/v4';

export const ModeSchema = z.enum(['o-train', 'bus', 'other']);
export type Mode = z.infer<typeof ModeSchema>;
