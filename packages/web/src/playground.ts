/** A form for one tool, built from the JSON Schema of its input. */
export type FieldKind = 'text' | 'number' | 'boolean' | 'choice' | 'json';

export type Field = {
  readonly name: string;
  readonly kind: FieldKind;
  readonly required: boolean;
  readonly description: string;
  readonly choices: readonly string[];
  /** What the tool does when the field is left empty, shown as a hint. */
  readonly defaultText: string;
  readonly min: number | null;
  readonly max: number | null;
};

type SchemaNode = {
  type?: string;
  description?: string;
  enum?: unknown[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
};
type ObjectSchema = { properties?: Record<string, SchemaNode>; required?: string[] };

const kindOf = (node: SchemaNode): FieldKind => {
  if (node.enum !== undefined) return 'choice';
  if (node.type === 'string') return 'text';
  if (node.type === 'integer' || node.type === 'number') return 'number';
  if (node.type === 'boolean') return 'boolean';
  return 'json';
};

/** The fields of an object schema, in the order the tool declares them, required ones first. */
export function fieldsOf(schema: ObjectSchema): Field[] {
  const required = new Set(schema.required ?? []);
  const fields = Object.entries(schema.properties ?? {}).map(([name, node]): Field => ({
    name,
    kind: kindOf(node),
    required: required.has(name),
    description: node.description ?? '',
    choices: (node.enum ?? []).map(String),
    defaultText: node.default === undefined ? '' : typeof node.default === 'string' ? node.default : JSON.stringify(node.default),
    min: node.minimum ?? null,
    max: node.maximum ?? null,
  }));
  return [...fields.filter((field) => field.required), ...fields.filter((field) => !field.required)];
}

export type Built = { readonly ok: true; readonly arguments: Record<string, unknown> } | { readonly ok: false; readonly errors: Record<string, string> };

export type FieldErrors = { readonly required: string; readonly number: string; readonly json: string };

/** Turns what was typed into the tool's arguments. An empty field is left out, so the tool's default applies. */
export function buildArguments(fields: readonly Field[], values: Readonly<Record<string, string>>, messages: FieldErrors): Built {
  const built: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const raw = (values[field.name] ?? '').trim();
    if (raw === '') {
      if (field.required) errors[field.name] = messages.required;
      continue;
    }
    if (field.kind === 'number') {
      const value = Number(raw);
      if (!Number.isFinite(value)) errors[field.name] = messages.number;
      else built[field.name] = value;
    } else if (field.kind === 'boolean') {
      built[field.name] = raw === 'true';
    } else if (field.kind === 'json') {
      try {
        built[field.name] = JSON.parse(raw);
      } catch {
        errors[field.name] = messages.json;
      }
    } else {
      built[field.name] = raw;
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, arguments: built };
}

/** The values a form starts with, from a tool's example arguments. */
export function startingValues(example: Readonly<Record<string, unknown>>): Record<string, string> {
  return Object.fromEntries(Object.entries(example).map(([name, value]) => [name, typeof value === 'string' ? value : JSON.stringify(value)]));
}
