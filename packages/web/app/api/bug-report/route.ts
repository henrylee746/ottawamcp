import { buildGitHubIssueUrl, MAX_BODY_BYTES, MAX_USER_AGENT_LENGTH } from '../../../src/bug-report.ts';
import { bugReportSchema, isBugReportTokenConfigured, submitBugReportToGitHub } from '../../../src/bug-report-submit.ts';
import { waitSecondsForBugReport } from '../../../src/tools/rate-limit.ts';

const answer = (status: number, body: object, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!host) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function GET(): Promise<Response> {
  return answer(200, { enabled: isBugReportTokenConfigured() });
}

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return answer(403, { status: 'forbidden' });

  const wait = waitSecondsForBugReport(request);
  if (wait > 0) return answer(429, { status: 'rate_limited', retryAfter: wait }, { 'retry-after': String(wait) });

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) return answer(413, { status: 'invalid' });

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return answer(400, { status: 'invalid' });
  }
  if (rawText.length > MAX_BODY_BYTES) return answer(413, { status: 'invalid' });

  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return answer(400, { status: 'invalid' });
  }

  const parsed = bugReportSchema.safeParse(json);
  if (!parsed.success) return answer(400, { status: 'invalid' });

  // Silently accept honeypot submissions so automated bots don't learn they were caught.
  if (parsed.data.website && parsed.data.website.trim().length > 0) return answer(201, { status: 'created' });

  const headerUserAgent = request.headers.get('user-agent')?.slice(0, MAX_USER_AGENT_LENGTH);
  const report = {
    ...parsed.data,
    ...(parsed.data.includeContext !== false && !parsed.data.userAgent && headerUserAgent
      ? { userAgent: headerUserAgent }
      : {}),
  };

  const result = await submitBugReportToGitHub({ report });
  if (result.status === 'created') return answer(201, result);

  const fallbackUrl = buildGitHubIssueUrl(report);
  if (result.status === 'unconfigured') return answer(503, { status: 'unconfigured', fallbackUrl });
  return answer(502, { status: 'unavailable', reason: result.reason, fallbackUrl });
}
