import * as z from 'zod/v4';
import { type Agency, AgencySchema } from './schedule/agency.ts';
import type { Language } from './traffic/feeds.ts';

type AgencyFare = {
  readonly cardCents: number;
  readonly cashCents: number;
};

/**
 * Published adult single-ride fares in cents.
 * - OC Transpo (octranspo.com, 2026): PRESTO / O-Payment $4.10, cash $4.15.
 * - STO (sto.ca): Multi e-wallet $4.00 in 2026 and $4.10 from 2027-01-01, cash / paper ticket $4.75.
 */
const FARES: Readonly<Record<Agency, AgencyFare>> = {
  'oc-transpo': { cardCents: 410, cashCents: 415 },
  sto: { cardCents: 400, cashCents: 475 },
};

const STO_2027_FROM = '2027-01-01';
const STO_2027_FARE: AgencyFare = { cardCents: 410, cashCents: 475 };

const STO_TRANSFER_MINUTES = 120;

const OVERNIGHT_START = 22 * 60 + 30;
const OVERNIGHT_END = 2 * 60 + 45;
const OVERNIGHT_VALID_UNTIL = { hour: 4, minute: 30 } as const;

type WindowBand = { readonly startMinutes: number; readonly endMinutes: number; readonly minutes: number };

const OC_TRANSPO_WEEKDAY_WINDOWS: readonly WindowBand[] = [
  { startMinutes: OVERNIGHT_END, endMinutes: 6 * 60 + 30, minutes: 105 },
  { startMinutes: 6 * 60 + 30, endMinutes: 15 * 60, minutes: 90 },
  { startMinutes: 15 * 60, endMinutes: OVERNIGHT_START, minutes: 105 },
];

const OC_TRANSPO_WEEKEND_DAY_MINUTES = 90;

export const FareEstimateSchema = z.object({
  currency: z.literal('CAD'),
  amount: z.number().describe('Estimated adult single-ride total in CAD using smart card or contactless (PRESTO / O-Payment for OC Transpo, Multi e-wallet for STO).'),
  cash_amount: z.number().describe('Estimated adult cash total in CAD (exact change).'),
  agency: AgencySchema.describe('Agency collecting the first fare (oc-transpo or sto).'),
  transfers_included: z.boolean().describe('True when every boarding in this option fits inside one fare transfer window.'),
  note: z.string().describe('Short note saying the estimate uses published adult rates and that discounts and passes are not applied.'),
});

export type FareEstimate = z.infer<typeof FareEstimateSchema>;
export type FareRide = { readonly agency: Agency; readonly depart: string };

function fareAt(agency: Agency, departMs: number, timezone: string): AgencyFare {
  const date = Temporal.Instant.fromEpochMilliseconds(departMs).toZonedDateTimeISO(timezone).toPlainDate().toString();
  return agency === 'sto' && date >= STO_2027_FROM ? STO_2027_FARE : FARES[agency];
}

function transferUntilMs(agency: Agency, departMs: number, timezone: string): number {
  if (agency === 'sto') return departMs + STO_TRANSFER_MINUTES * 60_000;

  const zdt = Temporal.Instant.fromEpochMilliseconds(departMs).toZonedDateTimeISO(timezone);
  const minuteOfDay = zdt.hour * 60 + zdt.minute;

  if (minuteOfDay >= OVERNIGHT_START) {
    return zdt.toPlainDate().add({ days: 1 }).toPlainDateTime(OVERNIGHT_VALID_UNTIL).toZonedDateTime(timezone).epochMilliseconds;
  }
  if (minuteOfDay < OVERNIGHT_END) {
    return zdt.toPlainDate().toPlainDateTime(OVERNIGHT_VALID_UNTIL).toZonedDateTime(timezone).epochMilliseconds;
  }

  const isWeekday = zdt.dayOfWeek >= 1 && zdt.dayOfWeek <= 5;
  const band = isWeekday
    ? OC_TRANSPO_WEEKDAY_WINDOWS.find((w) => minuteOfDay >= w.startMinutes && minuteOfDay < w.endMinutes)
    : undefined;
  const windowMinutes = band?.minutes ?? OC_TRANSPO_WEEKEND_DAY_MINUTES;
  return departMs + windowMinutes * 60_000;
}

function fareNote(language: Language, multipleWindows: boolean): string {
  if (language === 'fr') {
    const base =
      'Estimation adulte pour un passage selon les tarifs publiés (PRESTO/O-Paiement ou porte-monnaie Multi de la STO). Les rabais jeunesse, aînés, faible revenu et les laissez-passer ne sont pas appliqués.';
    return multipleWindows ? `${base} Le trajet dépasse une fenêtre de correspondance.` : base;
  }
  const base =
    'Adult single-ride estimate from published fares (PRESTO/O-Payment or STO Multi e-wallet). Youth, senior, low-income discounts, and passes are not applied.';
  return multipleWindows ? `${base} Trip spans more than one transfer window.` : base;
}

export function estimateFare(rides: readonly FareRide[], timezone: string, language: Language = 'en'): FareEstimate | null {
  if (rides.length === 0) return null;

  const sorted = [...rides].sort((a, b) => Date.parse(a.depart) - Date.parse(b.depart));
  let cardCents = 0;
  let cashCents = 0;
  let payments = 0;
  let validUntilMs = -Infinity;
  const firstAgency = sorted[0]!.agency;

  for (const ride of sorted) {
    const departMs = Date.parse(ride.depart);
    if (departMs > validUntilMs) {
      const fare = fareAt(ride.agency, departMs, timezone);
      cardCents += fare.cardCents;
      cashCents += fare.cashCents;
      payments += 1;
      validUntilMs = transferUntilMs(ride.agency, departMs, timezone);
    }
  }

  return {
    currency: 'CAD',
    amount: Math.round(cardCents) / 100,
    cash_amount: Math.round(cashCents) / 100,
    agency: firstAgency,
    transfers_included: payments === 1,
    note: fareNote(language, payments > 1),
  };
}
