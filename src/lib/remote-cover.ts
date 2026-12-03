/**
 * Fetch a stored cover without sending a reader's browser to a tracking host.
 * This module is used only by the authenticated book-id image endpoint.
 *
 * DNS is resolved once for each redirect hop and pinned to a verified public
 * IPv4 address for the TLS connection. No IP literals, intranet addresses,
 * non-HTTPS requests or automatic redirects are allowed. This is deliberately
 * more conservative than an unrestricted image proxy.
 */
import "server-only";

import { lookup } from "node:dns/promises";
import { request } from "node:https";

import { isPublicIpv4, safeCoverDestination, hasImageSignature } from "./cover-proxy-policy";

export const COVER_MAX_BYTES = 3 * 1024 * 1024;
export type RemoteCover = { bytes: Uint8Array; contentType: string };

/** Never follow an unknown Location using the request library itself. */
async function oneHop(url: URL): Promise<RemoteCover | { redirect: string } | null> {
  const addresses = await lookup(url.hostname, { family: 4, all: true });
  if (!addresses.length || addresses.some((entry) => !isPublicIpv4(entry.address))) return null;
  const publicAddress = addresses[0].address;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: RemoteCover | { redirect: string } | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const req = request(url, {
      method: "GET",
      timeout: 8000,
      headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif", "Accept-Encoding": "identity" },
      lookup: (_hostname, _options, callback) => callback(null, publicAddress, 4),
    }, (res) => {
      const status = res.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = res.headers.location;
        res.resume();
        return finish(location ? { redirect: location } : null);
      }
      const mime = String(res.headers["content-type"] ?? "").split(";")[0].toLowerCase().trim();
      const length = Number(res.headers["content-length"] ?? 0);
      if (status !== 200 || !["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"].includes(mime) ||
        (length && (!Number.isFinite(length) || length > COVER_MAX_BYTES))) {
        res.resume();
        return finish(null);
      }
      const chunks: Buffer[] = [];
      let total = 0;
      res.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > COVER_MAX_BYTES) {
          res.destroy();
          finish(null);
        } else chunks.push(chunk);
      });
      res.on("end", () => {
        const bytes = Buffer.concat(chunks);
        finish(bytes.length && hasImageSignature(bytes, mime) ? { bytes, contentType: mime } : null);
      });
      res.on("error", () => finish(null));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => finish(null));
    req.end();
  });
}

export async function fetchStoredCover(value: string): Promise<RemoteCover | null> {
  let url = safeCoverDestination(value);
  for (let hop = 0; hop < 4 && url; hop++) {
    try {
      const result = await oneHop(url);
      if (!result) return null;
      if ("bytes" in result) return result;
      url = safeCoverDestination(new URL(result.redirect, url).href);
    } catch { return null; }
  }
  return null;
}
