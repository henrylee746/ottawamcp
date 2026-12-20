import * as z from 'zod/v4';

export const ToolErrorCodeSchema = z.enum([
  'NO_DATABASE',
  'OUTDATED_DATABASE',
  'UNKNOWN_STOP',
  'UNKNOWN_ROUTE',
  'OUT_OF_FEED_RANGE',
  'INVALID_INPUT',
  'UPSTREAM_UNAVAILABLE',
  'NO_PLACE_INDEX',
]);
export type ToolErrorCode = z.infer<typeof ToolErrorCodeSchema>;

export class ToolError extends Error {
  readonly code: ToolErrorCode;
  /** The message in French, for a tool that takes a `language` input. Without one, the English message is used. */
  readonly french: string | undefined;

  constructor(code: ToolErrorCode, message: string, french?: string) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
    this.french = french;
  }
}

/** The text of an `isError` result. The code stays the same in every language. */
export function toolErrorText(error: ToolError, language: 'en' | 'fr' = 'en'): string {
  return `${error.code}: ${language === 'fr' ? (error.french ?? error.message) : error.message}`;
}

/** Reads `toolErrorText` back, or returns null when the text is some other error. */
export function parseToolErrorText(text: string): { code: ToolErrorCode; message: string } | null {
  const separator = text.indexOf(': ');
  if (separator === -1) return null;
  const code = ToolErrorCodeSchema.safeParse(text.slice(0, separator));
  return code.success ? { code: code.data, message: text.slice(separator + 2) } : null;
}
