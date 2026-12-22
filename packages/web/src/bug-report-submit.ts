import { z } from 'zod';
import {
  BUG_REPORT_CATEGORIES,
  BUG_REPORT_REPO,
  buildIssuePayload,
  MAX_CONTACT_LENGTH,
  MAX_DETAILS_LENGTH,
  MAX_PAGE_LENGTH,
  MAX_SUMMARY_LENGTH,
  MAX_USER_AGENT_LENGTH,
  MAX_VIEWPORT_LENGTH,
} from './bug-report.ts';

const GITHUB_TIMEOUT_MS = 10_000;

export const bugReportSchema = z.object({
  category: z.enum(BUG_REPORT_CATEGORIES),
  summary: z.string().trim().min(5).max(MAX_SUMMARY_LENGTH),
  details: z.string().trim().min(10).max(MAX_DETAILS_LENGTH),
  contact: z.string().trim().max(MAX_CONTACT_LENGTH).optional(),
  language: z.enum(['en', 'fr']),
  includeContext: z.boolean().optional(),
  page: z.string().max(MAX_PAGE_LENGTH).optional(),
  viewport: z.string().max(MAX_VIEWPORT_LENGTH).optional(),
  userAgent: z.string().max(MAX_USER_AGENT_LENGTH).optional(),
  // Honeypot field: hidden from people, left blank by browsers.
  website: z.string().max(200).optional(),
});

export type BugReportInput = z.infer<typeof bugReportSchema>;

export type SubmitBugReportResult =
  | { readonly status: 'created'; readonly issueNumber: number; readonly issueUrl: string }
  | { readonly status: 'unconfigured' }
  | { readonly status: 'unavailable'; readonly reason: 'rate_limited' | 'auth' | 'upstream_error' | 'timeout' | 'network' };

export function isBugReportTokenConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env['GITHUB_ISSUES_TOKEN']?.trim());
}

export function configuredBugReportRepo(env: NodeJS.ProcessEnv = process.env): string {
  const candidate = env['GITHUB_ISSUES_REPO']?.trim();
  if (candidate && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(candidate)) return candidate;
  return BUG_REPORT_REPO;
}

type SubmitOptions = {
  readonly report: BugReportInput;
  readonly token?: string | undefined;
  readonly repo?: string | undefined;
  readonly nowIso?: string | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
  readonly timeoutMs?: number | undefined;
};

export async function submitBugReportToGitHub({
  report,
  token = process.env['GITHUB_ISSUES_TOKEN']?.trim() ?? '',
  repo = configuredBugReportRepo(),
  nowIso,
  fetchImpl = fetch,
  timeoutMs = GITHUB_TIMEOUT_MS,
}: SubmitOptions): Promise<SubmitBugReportResult> {
  if (!token) return { status: 'unconfigured' };
  const payload = buildIssuePayload(report, nowIso);
  try {
    const response = await fetchImpl(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'ottawamcp-web',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        title: payload.title,
        body: payload.body,
        labels: payload.labels,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.ok) {
      const data = (await response.json()) as { number?: unknown; html_url?: unknown };
      if (typeof data.number === 'number' && typeof data.html_url === 'string') {
        return { status: 'created', issueNumber: data.number, issueUrl: data.html_url };
      }
      return { status: 'unavailable', reason: 'upstream_error' };
    }
    if (response.status === 401 || response.status === 403) {
      const remaining = response.headers.get('x-ratelimit-remaining');
      if (remaining === '0') return { status: 'unavailable', reason: 'rate_limited' };
      const detail = (await response.json().catch(() => ({}))) as { message?: unknown };
      console.warn(
        `bug-report GitHub API ${response.status} for ${repo}: ${typeof detail.message === 'string' ? detail.message : 'auth error'}`,
      );
      return { status: 'unavailable', reason: 'auth' };
    }
    if (response.status === 429) return { status: 'unavailable', reason: 'rate_limited' };
    return { status: 'unavailable', reason: 'upstream_error' };
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return { status: 'unavailable', reason: 'timeout' };
    }
    return { status: 'unavailable', reason: 'network' };
  }
}
