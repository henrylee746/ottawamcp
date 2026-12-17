export type ToolErrorCode =
  | 'NO_DATABASE'
  | 'OUTDATED_DATABASE'
  | 'UNKNOWN_STOP'
  | 'UNKNOWN_ROUTE'
  | 'OUT_OF_FEED_RANGE'
  | 'INVALID_INPUT'
  | 'UPSTREAM_UNAVAILABLE';

export class ToolError extends Error {
  readonly code: ToolErrorCode;

  constructor(code: ToolErrorCode, message: string) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
  }
}
