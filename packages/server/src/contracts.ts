import { ToolErrorCodeSchema } from './errors.ts';

type Schema = {
  type?: string | string[];
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  enum?: unknown[];
  const?: unknown;
  anyOf?: Schema[];
  oneOf?: Schema[];
  additionalProperties?: boolean | Schema;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  $ref?: string;
  $defs?: Record<string, Schema>;
};

export type ToolContract = {
  readonly name: string;
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly inputSchema: object;
  readonly outputSchema?: object | undefined;
  readonly annotations?: { readonly readOnlyHint?: boolean | undefined; readonly openWorldHint?: boolean | undefined } | undefined;
};

type Row = { readonly path: string; readonly type: string; readonly required: boolean; readonly note: string };

const cell = (text: string) => text.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim();
const literal = (value: unknown) => `\`${JSON.stringify(value)}\``;

function resolve(schema: Schema, root: Schema): Schema {
  if (schema.$ref === undefined) return schema;
  const target = schema.$ref.replace(/^#\/\$defs\//, '');
  const found = root.$defs?.[target];
  if (found === undefined) throw new Error(`contracts: unresolved reference ${schema.$ref}`);
  return { ...found, ...(schema.description === undefined ? {} : { description: schema.description }) };
}

/** The type as a reader says it: `string`, `"en" | "fr"`, `string | null`, `object[]`. */
function typeOf(raw: Schema, root: Schema): string {
  const schema = resolve(raw, root);
  if (schema.const !== undefined) return literal(schema.const);
  if (schema.enum) return schema.enum.map(literal).join(' \\| ');
  const union = schema.anyOf ?? schema.oneOf;
  if (union) return [...new Set(union.map((member) => typeOf(member, root)))].join(' \\| ');
  if (Array.isArray(schema.type)) return schema.type.join(' \\| ');
  if (schema.type === 'array') return `${typeOf(schema.items ?? {}, root)}[]`;
  if (schema.type === 'object' && schema.properties === undefined && typeof schema.additionalProperties === 'object') {
    return `map of ${typeOf(schema.additionalProperties, root)}`;
  }
  return schema.type ?? 'any';
}

function noteOf(schema: Schema): string {
  const parts = [schema.description ?? ''];
  if (schema.default !== undefined) parts.push(`Default ${literal(schema.default)}.`);
  // zod gives every integer the bounds of a safe integer, which says nothing.
  const bound = (value: number | undefined) => (value === undefined || Math.abs(value) >= Number.MAX_SAFE_INTEGER ? undefined : value);
  const [low, high] = [bound(schema.minimum), bound(schema.maximum)];
  if (low !== undefined || high !== undefined) parts.push(`Range ${low ?? '…'} to ${high ?? '…'}.`);
  return cell(parts.filter(Boolean).join(' '));
}

/** The part of a field that has fields of its own: the object, or the objects of an array, possibly beside `null`. */
function nestedPart(raw: Schema, root: Schema): { readonly object: Schema; readonly inArray: boolean } | null {
  const schema = resolve(raw, root);
  const union = schema.anyOf ?? schema.oneOf;
  if (union) {
    for (const member of union) {
      const found = nestedPart(member, root);
      if (found) return found;
    }
    return null;
  }
  if (schema.type === 'array' && schema.items) {
    const items = resolve(schema.items, root);
    return items.properties ? { object: items, inArray: true } : null;
  }
  return schema.properties ? { object: schema, inArray: false } : null;
}

function table(schema: Schema): string {
  const rows: Row[] = [];
  const walk = (node: Schema, prefix: string): void => {
    for (const [name, child] of Object.entries(node.properties ?? {})) {
      const path = prefix === '' ? name : `${prefix}.${name}`;
      rows.push({ path, type: typeOf(child, schema), required: (node.required ?? []).includes(name), note: noteOf(resolve(child, schema)) });
      const nested = nestedPart(child, schema);
      if (nested) walk(nested.object, nested.inArray ? `${path}[]` : path);
    }
  };
  walk(resolve(schema, schema), '');
  if (rows.length === 0) return '_No fields._\n';
  return [
    '| Field | Type | Required | Notes |',
    '| --- | --- | --- | --- |',
    ...rows.map((row) => `| \`${row.path}\` | ${row.type} | ${row.required ? 'yes' : 'no'} | ${row.note} |`),
    '',
  ].join('\n');
}

const ERROR_MEANINGS: Readonly<Record<string, string>> = {
  NO_DATABASE: 'The timetable file has not been built yet.',
  OUTDATED_DATABASE: 'The timetable file was built by another version and needs a rebuild.',
  UNKNOWN_STOP: 'The stop code is not in the timetable.',
  UNKNOWN_ROUTE: 'The route does not serve that stop.',
  OUT_OF_FEED_RANGE: 'The date or time is outside the loaded timetable.',
  INVALID_INPUT: 'The arguments were understood but cannot be used together.',
  UPSTREAM_UNAVAILABLE: 'The City of Ottawa traffic service did not answer.',
  NO_PLACE_INDEX: 'Address search needs the street file, which this server does not have.',
};

/** The markdown of contracts.md. It is built from the tools a server lists, so the file cannot say anything the tools do not. */
export function renderContracts(tools: readonly ToolContract[]): string {
  const sorted = [...tools].sort((a, b) => a.name.localeCompare(b.name));
  const out: string[] = [
    '# Tool contracts',
    '',
    'Every tool of the ottawamcp server, with its arguments and the structured result it returns. This file is generated from the tool definitions by `bun run build:contracts`, and a test fails when it is out of date. Edit the tool, not this file.',
    '',
    'Every tool also returns a short text summary next to the structured result. A failed call sets `isError` and returns text that starts with one of the error codes below.',
    '',
    '| Tool | What it does |',
    '| --- | --- |',
    ...sorted.map((tool) => `| [\`${tool.name}\`](#${tool.name}) | ${cell(tool.title ?? tool.name)} |`),
    '',
  ];
  for (const tool of sorted) {
    out.push(`## ${tool.name}`, '');
    const hints = [tool.annotations?.readOnlyHint ? 'read-only' : null, tool.annotations?.openWorldHint ? 'reads live feeds' : 'reads the timetable only'].filter(Boolean);
    out.push(`**${tool.title ?? tool.name}** (${hints.join(', ')})`, '', tool.description ?? '', '', '### Arguments', '', table(tool.inputSchema as Schema));
    out.push('### Result', '', tool.outputSchema ? table(tool.outputSchema as Schema) : '_No structured result._\n');
  }
  out.push('## Errors', '', '| Code | Meaning |', '| --- | --- |', ...ToolErrorCodeSchema.options.map((code) => `| \`${code}\` | ${ERROR_MEANINGS[code] ?? ''} |`), '');
  const missing = ToolErrorCodeSchema.options.filter((code) => ERROR_MEANINGS[code] === undefined);
  if (missing.length > 0) throw new Error(`contracts: no meaning written for error code ${missing.join(', ')}`);
  return `${out.join('\n')}\n`;
}
