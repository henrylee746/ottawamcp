import { buildGitHubIssueUrl, MAX_BODY_BYTES, MAX_USER_AGENT_LENGTH } from '../../../src/bug-report.ts';
import { bugReportSchema, isBugReportTokenConfigured, submitBugReportToGitHub } from '../../../src/bug-report-submit.ts';
import { waitSecondsForBugReport } from '../../../src/tools/rate-limit.ts';

const NO_STORE = { 'cache-control': 'no-store' };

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
  return Response.json({ enabled: isBugReportTokenConfigured() }, { headers: NO_STORE });
}

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) {
    return Response.json({ status: 'forbidden' }, { status: 403, headers: NO_STORE });
  }

  const wait = waitSecondsForBugReport(request);
  if (wait > 0) {
    return Response.json(
      { status: 'rate_limited', retryAfter: wait },
      { status: 429, headers: { ...NO_STORE, 'retry-after': String(wait) } },
    );
  }

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return Response.json({ status: 'invalid' }, { status: 413, headers: NO_STORE });
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return Response.json({ status: 'invalid' }, { status: 400, headers: NO_STORE });
  }
  if (rawText.length > MAX_BODY_BYTES) {
    return Response.json({ status: 'invalid' }, { status: 413, headers: NO_STORE });
  }

  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return Response.json({ status: 'invalid' }, { status: 400, headers: NO_STORE });
  }

  const parsed = bugReportSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ status: 'invalid' }, { status: 400, headers: NO_STORE });
  }

  // Silently accept honeypot submissions so automated bots don't learn they were caught.
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return Response.json({ status: 'created' }, { status: 201, headers: NO_STORE });
  }

  const headerUserAgent = request.headers.get('user-agent')?.slice(0, MAX_USER_AGENT_LENGTH);
  const report = {
    ...parsed.data,
    ...(parsed.data.includeContext !== false && !parsed.data.userAgent && headerUserAgent
      ? { userAgent: headerUserAgent }
      : {}),
  };

  const result = await submitBugReportToGitHub({ report });
  if (result.status === 'created') {
    return Response.json(result, { status: 201, headers: NO_STORE });
  }

  const fallbackUrl = buildGitHubIssueUrl(report);
  if (result.status === 'unconfigured') {
    return Response.json({ status: 'unconfigured', fallbackUrl }, { status: 503, headers: NO_STORE });
  }
  return Response.json({ status: 'unavailable', reason: result.reason, fallbackUrl }, { status: 502, headers: NO_STORE });
}
