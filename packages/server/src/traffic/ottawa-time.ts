import * as z from 'zod/v4';

const OTTAWA = 'America/Toronto';

/** City feed local times ("2026-03-13 15:25:00", "2026-03-23T06:00") as ISO 8601 with Ottawa offset. */
export const ottawaTime = z.string().transform((value, ctx) => {
  try {
    return Temporal.PlainDateTime.from(value.trim().replace(' ', 'T'))
      .toZonedDateTime(OTTAWA)
      .toString({ timeZoneName: 'never', smallestUnit: 'minute' });
  } catch {
    ctx.addIssue({ code: 'custom', message: `Unreadable local time "${value}"` });
    return z.NEVER;
  }
});
