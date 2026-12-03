import { describe, expect, test } from "vitest";

import { hasImageSignature, isPublicIpv4, safeCoverDestination } from "@/lib/cover-proxy-policy";

describe("cover proxy destination security", () => {
  test("allows custom HTTPS cover hosts; refuses credentials, local and IP addresses", () => {
    expect(safeCoverDestination("https://cdn.example.com/img/c.jpg")?.hostname).toBe("cdn.example.com");
    for (const value of ["http://cdn.example.com/a.png", "https://x:y@host.com/c.png",
      "https://127.0.0.1/x", "https://[::1]/x", "https://localhost/a", "https://host.local/a",
      "https://host:8080/a.png", "javascript:alert(1)", "https://host.invalid/a", "garbage"])
      expect(safeCoverDestination(value), value).toBeNull();
  });
  test("rejects private and special-use IPv4 answers, accepts public ones", () => {
    for (const ip of ["127.0.0.1", "10.0.0.1", "172.16.1.1", "192.168.1.1", "169.254.169.254",
      "100.64.0.1", "198.18.2.2", "192.0.2.1", "203.0.113.2", "224.0.0.1"])
      expect(isPublicIpv4(ip), ip).toBe(false);
    expect(isPublicIpv4("8.8.8.8")).toBe(true);
    expect(isPublicIpv4("1.1.1.1")).toBe(true);
  });
  test("rejects SVG/HTML and malformed file disguises, accepts signature-backed formats", () => {
    const jpeg = new Uint8Array([255,216,255,224]);
    expect(hasImageSignature(jpeg, "image/jpeg")).toBe(true);
    expect(hasImageSignature(new TextEncoder().encode("<svg onload=alert(1)>"), "image/jpeg")).toBe(false);
    expect(hasImageSignature(new TextEncoder().encode("<svg/>"), "image/svg+xml")).toBe(false);
  });
});
