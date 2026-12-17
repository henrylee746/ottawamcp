import * as z from 'zod/v4';

export const AgencySchema = z.enum(['oc-transpo', 'sto']);
export type Agency = z.infer<typeof AgencySchema>;

type AgencyRules = {
  /** Prefixed to the feed's trip and service ids so two feeds cannot collide. */
  readonly idPrefix: string;
  /** Whether the feed's stop codes are the ones riders look up. STO's are also 4 digits, and repeat OC Transpo's. */
  readonly riderStopCodes: boolean;
};

/** OC Transpo's trip ids stay bare because its live data refers to them. */
export const AGENCIES: Readonly<Record<Agency, AgencyRules>> = {
  'oc-transpo': { idPrefix: '', riderStopCodes: true },
  sto: { idPrefix: 'sto:', riderStopCodes: false },
};
