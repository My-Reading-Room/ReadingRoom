/**
 * Content Security Policy violation reports (#8): turns what a browser posts
 * to /api/csp-report into short, safe summaries for the server log. Browsers
 * send two shapes: the older `report-uri` one ({"csp-report": {...}}, as
 * application/csp-report) and the Reporting API's (an array of
 * {type: "csp-violation", body: {...}}, as application/reports+json).
 *
 * Addresses can carry tokens or emails in their query strings, so only the
 * origin and path of any URL are kept, and every value is length-capped.
 */

export const CSP_REPORT_PATH = "/api/csp-report";
/** Reports larger than this are refused before parsing. */
export const MAX_CSP_REPORT_BYTES = 16 * 1024;
const MAX_REPORTS = 20;
const MAX_TEXT = 200;

export type CspViolation = {
  directive: string;
  blocked: string;
  page: string;
  source: string | null;
  line: number | null;
  disposition: string;
};

/** Origin and path of a URL; keywords such as "inline" or "eval" pass through. */
export function safeUrl(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  try {
    const url = new URL(text);
    if (url.protocol === "data:" || url.protocol === "blob:") return url.protocol;
    return `${url.origin}${url.pathname}`.slice(0, MAX_TEXT);
  } catch {
    // Not a URL: a CSP keyword ("inline", "eval", "self"); never a path with a query.
    return text.split(/[?#]/)[0].slice(0, MAX_TEXT);
  }
}

const text = (value: unknown, fallback = "") =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_TEXT) : fallback;
const lineNumber = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;

/** One report body, in either the legacy (kebab-case) or Reporting API (camelCase) field names. */
function summarize(body: Record<string, unknown>): CspViolation | null {
  const directive = text(
    body.effectiveDirective ?? body["effective-directive"] ?? body["violated-directive"],
  );
  if (!directive) return null;
  const source = safeUrl(body.sourceFile ?? body["source-file"]);
  return {
    directive,
    blocked: safeUrl(body.blockedURL ?? body["blocked-uri"]),
    page: safeUrl(body.documentURL ?? body["document-uri"]),
    source: source || null,
    line: lineNumber(body.lineNumber ?? body["line-number"]),
    disposition: text(body.disposition, "enforce"),
  };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The violations in a posted report, or [] if it isn't one. Never throws. */
export function parseCspReports(raw: string): CspViolation[] {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  const bodies: unknown[] = Array.isArray(data)
    ? data.filter((r) => isObject(r) && r.type === "csp-violation").map((r) => r.body)
    : isObject(data) && isObject(data["csp-report"])
      ? [data["csp-report"]]
      : [];
  return bodies
    .slice(0, MAX_REPORTS)
    .filter(isObject)
    .map(summarize)
    .filter((v): v is CspViolation => v !== null);
}
