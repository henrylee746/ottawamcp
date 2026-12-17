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

  constructor(code: ToolErrorCode, message: string) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
  }
}

/** The text of an `isError` result. */
export function toolErrorText({ code, message }: ToolError): string {
  return `${code}: ${message}`;
}

/** Reads `toolErrorText` back, or returns null when the text is some other error. */
export function parseToolErrorText(text: string): { code: ToolErrorCode; message: string } | null {
  const separator = text.indexOf(': ');
  const code = ToolErrorCodeSchema.safeParse(text.slice(0, separator));
  return code.success ? { code: code.data, message: text.slice(separator + 2) } : null;
}
