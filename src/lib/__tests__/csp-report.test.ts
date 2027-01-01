import { describe, expect, test } from "vitest";

import { parseCspReports, safeUrl } from "../csp-report";

describe("safeUrl", () => {
  test("keeps only origin and path, dropping query strings and fragments", () => {
    expect(safeUrl("https://example.org/reset?token=secret&email=a@b.c#x")).toBe(
      "https://example.org/reset",
    );
  });
  test("passes CSP keywords through and collapses data/blob URLs", () => {
    expect(safeUrl("inline")).toBe("inline");
    expect(safeUrl("eval")).toBe("eval");
    expect(safeUrl("data:image/png;base64,AAAA")).toBe("data:");
  });
  test("a relative path never keeps its query", () => {
    expect(safeUrl("/books?q=private")).toBe("/books");
  });
  test("non-strings become empty", () => {
    expect(safeUrl(42)).toBe("");
    expect(safeUrl(undefined)).toBe("");
  });
});

describe("parseCspReports", () => {
  test("reads the legacy report-uri shape", () => {
    const raw = JSON.stringify({
      "csp-report": {
        "document-uri": "https://app.example/settings?x=1",
        "violated-directive": "script-src-elem",
        "effective-directive": "script-src-elem",
        "blocked-uri": "https://evil.example/x.js?c=cookie",
        "source-file": "https://app.example/_next/chunk.js",
        "line-number": 12,
        disposition: "enforce",
      },
    });
    expect(parseCspReports(raw)).toEqual([
      {
        directive: "script-src-elem",
        blocked: "https://evil.example/x.js",
        page: "https://app.example/settings",
        source: "https://app.example/_next/chunk.js",
        line: 12,
        disposition: "enforce",
      },
    ]);
  });

  test("reads Reporting API batches and skips other report types", () => {
    const raw = JSON.stringify([
      {
        type: "csp-violation",
        body: {
          documentURL: "https://app.example/today",
          effectiveDirective: "img-src",
          blockedURL: "https://tracker.example/p.gif?id=1",
          disposition: "report",
        },
      },
      { type: "deprecation", body: { id: "x" } },
    ]);
    expect(parseCspReports(raw)).toEqual([
      {
        directive: "img-src",
        blocked: "https://tracker.example/p.gif",
        page: "https://app.example/today",
        source: null,
        line: null,
        disposition: "report",
      },
    ]);
  });

  test("ignores anything that isn't a report, without throwing", () => {
    expect(parseCspReports("not json")).toEqual([]);
    expect(parseCspReports("null")).toEqual([]);
    expect(parseCspReports(JSON.stringify({ hello: "world" }))).toEqual([]);
    expect(parseCspReports(JSON.stringify([{ type: "csp-violation", body: {} }]))).toEqual([]);
  });

  test("caps the batch and every value's length", () => {
    const one = { type: "csp-violation", body: { effectiveDirective: "x".repeat(500) } };
    const reports = parseCspReports(JSON.stringify(Array.from({ length: 50 }, () => one)));
    expect(reports).toHaveLength(20);
    expect(reports[0].directive).toHaveLength(200);
  });
});
