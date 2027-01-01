// Where browsers send Content Security Policy violations (#8). Public, because
// browsers post reports without the reader's session. Reports are only logged
// (Vercel's function logs), never stored; see src/lib/csp-report.ts.
import { NextResponse, type NextRequest } from "next/server";

import { MAX_CSP_REPORT_BYTES, parseCspReports } from "@/lib/csp-report";
import { rateLimit } from "@/utils/api/rate-limit";

const ACCEPTED = ["application/csp-report", "application/reports+json", "application/json"];

export async function POST(request: NextRequest) {
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!ACCEPTED.includes(type)) return new NextResponse(null, { status: 415 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_CSP_REPORT_BYTES)
    return new NextResponse(null, { status: 413 });
  // Per address, so one noisy page or client can't flood the log. The address
  // is only a rate-limit key; it is never logged.
  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (!rateLimit(`csp-report:${address}`, { limit: 30, windowMs: 60_000 }).ok)
    return new NextResponse(null, { status: 429 });

  const raw = await request.text();
  if (raw.length > MAX_CSP_REPORT_BYTES) return new NextResponse(null, { status: 413 });
  for (const violation of parseCspReports(raw)) console.warn("[csp]", JSON.stringify(violation));
  return new NextResponse(null, { status: 204 });
}
