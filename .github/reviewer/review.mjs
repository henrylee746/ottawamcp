#!/usr/bin/env node
// The second reviewer: a model other than the author reads a PR's diff against its body. See docs/auto-merge.md.
//
//   cd .github/reviewer && bun install
//   ANTHROPIC_API_KEY=... node .github/reviewer/review.mjs --diff pr.diff --body body.md \
//     --title "docs: x" --author-model claude-opus-5-5 --model claude-fable-5-2
//
//   gh pr diff 86 > pr.diff; gh pr view 86 --json body --jq .body > body.md
//
// Prints the review as JSON. Exit code: 0 pass, 1 flag, 2 block, 64 bad usage. It never reads a PR itself, never writes
// to GitHub and has no tools. Every failure (no key, API error, refusal, a reply that breaks the schema, a diff too
// large to read whole) is a `block`, so a broken reviewer cannot let anything through.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const SCHEMA = JSON.parse(readFileSync(join(here, 'schema.json'), 'utf8'));
export const PROMPT = readFileSync(join(here, 'prompt.md'), 'utf8').trim();

export const DEFAULT_MODEL = 'claude-opus-5-5';
export const MAX_DIFF_CHARS = 120_000;
const RANK = { pass: 0, flag: 1, block: 2 };

/** Checks `value` against the subset of JSON Schema that schema.json uses. Returns a list of problems. */
export function validate(value, schema = SCHEMA, path = '$') {
  const fail = (message) => [`${path}: ${message}`];
  switch (schema.type) {
    case 'object': {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return fail('expected an object');
      const problems = [];
      for (const key of schema.required ?? []) if (!(key in value)) problems.push(`${path}.${key}: missing`);
      for (const key of Object.keys(value)) {
        if (!(key in schema.properties)) problems.push(`${path}.${key}: not in the schema`);
        else problems.push(...validate(value[key], schema.properties[key], `${path}.${key}`));
      }
      return problems;
    }
    case 'array':
      if (!Array.isArray(value)) return fail('expected an array');
      return value.flatMap((item, index) => validate(item, schema.items, `${path}[${index}]`));
    case 'string':
      if (typeof value !== 'string') return fail('expected a string');
      return schema.enum && !schema.enum.includes(value) ? fail(`${JSON.stringify(value)} is not one of ${schema.enum}`) : [];
    case 'boolean':
      return typeof value === 'boolean' ? [] : fail('expected a boolean');
    default:
      return fail(`the validator does not know type ${schema.type}`);
  }
}

const blockWith = (summary, extra = {}) => ({
  verdict: 'block',
  summary,
  unexplained_edits: [],
  claims_unsupported: [],
  verification: { present: false, kind: 'none', note: 'not reviewed' },
  ...extra,
});

/**
 * The model cannot talk its way to `pass`: whatever it lists decides the floor.
 * Returns the review with the verdict raised if needed, and says why.
 */
export function applyFloor(review) {
  let floor = 'pass';
  const why = [];
  if (review.unexplained_edits.length > 0) (floor = 'flag'), why.push('it lists unexplained edits');
  if (review.claims_unsupported.length > 0) (floor = 'flag'), why.push('it lists unsupported claims');
  if (!review.verification.present) (floor = 'flag'), why.push('the Verification section holds no evidence');
  if (RANK[review.verdict] >= RANK[floor]) return review;
  return { ...review, verdict: floor, summary: `${review.summary} (Raised to ${floor}: ${why.join(' and ')}.)` };
}

/** The request. The PR's own text goes only in the user turn, inside tags, never in the system prompt. */
export function buildRequest({ title, body, diff, model, outputFormat }) {
  return {
    model,
    max_tokens: 16000,
    system: PROMPT,
    output_config: { effort: 'high', format: outputFormat },
    messages: [
      {
        role: 'user',
        content: [
          `<pr_title>\n${title}\n</pr_title>`,
          `<pr_body>\n${body}\n</pr_body>`,
          `<diff>\n${diff}\n</diff>`,
        ].join('\n\n'),
      },
    ],
  };
}

/**
 * @param {{ title: string, body: string, diff: string, model?: string, authorModel?: string }} input
 * @param {{ client: { messages: { parse: Function } }, jsonSchemaOutputFormat: Function }} deps
 */
export async function review({ title, body, diff, model = DEFAULT_MODEL, authorModel }, deps) {
  if (!authorModel) return blockWith('The author model is unknown, so the reviewer cannot show it is a different one.');
  if (authorModel === model) return blockWith(`The reviewer and the author are both ${model}. Pick a different reviewer model.`);
  if (!diff.trim()) return blockWith('The diff is empty.');
  if (diff.length > MAX_DIFF_CHARS) {
    return blockWith(`The diff is ${diff.length} characters, over the ${MAX_DIFF_CHARS} limit. It is too large to review whole, and a partial read could miss the one hunk that matters.`);
  }

  let response;
  try {
    const request = buildRequest({ title, body, diff, model, outputFormat: deps.jsonSchemaOutputFormat(SCHEMA) });
    response = await deps.client.messages.parse(request);
  } catch (error) {
    return blockWith(`The review request failed: ${error.message}`);
  }
  if (response.stop_reason === 'refusal') return blockWith('The reviewer model declined to review this diff.');
  if (response.stop_reason === 'max_tokens') return blockWith('The review was cut off before it finished.');

  let parsed = response.parsed_output;
  if (parsed == null) {
    try {
      parsed = JSON.parse(response.content.find((block) => block.type === 'text')?.text ?? '');
    } catch {
      return blockWith('The reply was not JSON.');
    }
  }
  const problems = validate(parsed);
  if (problems.length > 0) return blockWith(`The reply broke the schema: ${problems.slice(0, 3).join('; ')}`);
  return applyFloor(parsed);
}

/** A comment for the PR. */
export function renderComment(result, { model, authorModel }) {
  const lines = [`## Second review: ${result.verdict}`, '', result.summary, ''];
  for (const edit of result.unexplained_edits) {
    lines.push(`- **Unexplained edit** \`${edit.file}\` (${edit.lines}): ${edit.what} ${edit.why_it_matters}`);
  }
  for (const claim of result.claims_unsupported) lines.push(`- **Unsupported claim** "${claim.claim}": ${claim.reason}`);
  lines.push(`- **Verification** (${result.verification.kind}): ${result.verification.note}`);
  lines.push('', `Reviewed by ${model}. Author: ${authorModel}.`);
  return lines.join('\n');
}

async function main(argv) {
  const flag = (name, fallback) => {
    const index = argv.indexOf(name);
    return index === -1 ? fallback : argv[index + 1];
  };
  const diffPath = flag('--diff');
  const bodyPath = flag('--body');
  const authorModel = flag('--author-model', process.env.AUTHOR_MODEL);
  const model = flag('--model', process.env.REVIEWER_MODEL ?? DEFAULT_MODEL);
  if (!diffPath || !bodyPath) {
    console.error('Usage: review.mjs --diff <file> --body <file> [--title <text>] --author-model <id> [--model <id>] [--comment]');
    process.exit(64);
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('ANTHROPIC_API_KEY is not set. This runner reads the key from that variable and takes no other source.');
    process.exit(64);
  }
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const { jsonSchemaOutputFormat } = await import('@anthropic-ai/sdk/helpers/json-schema');
  const result = await review(
    {
      title: flag('--title', ''),
      body: readFileSync(bodyPath, 'utf8'),
      diff: readFileSync(diffPath, 'utf8'),
      model,
      authorModel,
    },
    { client: new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }), jsonSchemaOutputFormat },
  );
  console.log(argv.includes('--comment') ? renderComment(result, { model, authorModel }) : JSON.stringify(result, null, 2));
  process.exit({ pass: 0, flag: 1, block: 2 }[result.verdict]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
