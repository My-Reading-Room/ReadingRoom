/** Defense-in-depth checks for remote image URLs fetched by the private cover proxy. */
import { isIP } from "node:net";

/** Refuse private, documentation, special-use and address-literal destinations. */
export function isPublicIpv4(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split(".").map(Number);
  if ([0, 10, 127].includes(a) || a >= 224 || (a === 100 && b >= 64 && b <= 127))
    return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 0 || b === 168 || (b === 88 && c === 99))) return false;
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return !(a === 192 && b === 0 && c === 2);
}

export function safeCoverDestination(value: string): URL | null {
  if (value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username || url.password || url.port || url.hostname.includes(":") ||
      !url.hostname || isIP(url.hostname) ||
      url.hostname === "localhost" || url.hostname.endsWith(".localhost") ||
      url.hostname.endsWith(".local") ||
      url.hostname.endsWith(".internal") ||
      url.hostname.endsWith(".invalid")
    ) return null;
    return url;
  } catch { return null; }
}

export function hasImageSignature(bytes: Uint8Array, type: string): boolean {
  const match = (...prefix: number[]) => prefix.every((byte, i) => bytes[i] === byte);
  if (type === "image/jpeg") return match(0xff, 0xd8, 0xff);
  if (type === "image/png") return match(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (type === "image/gif") return match(0x47, 0x49, 0x46, 0x38) && (bytes[4] === 0x39 || bytes[4] === 0x37);
  if (type === "image/webp") return match(0x52, 0x49, 0x46, 0x46) &&
    matchAt(bytes, [0x57, 0x45, 0x42, 0x50], 8);
  if (type === "image/avif") return matchAt(bytes, [0x66, 0x74, 0x79, 0x70], 4) &&
    (matchAt(bytes, [0x61, 0x76, 0x69, 0x66], 8) || matchAt(bytes, [0x61, 0x76, 0x69, 0x73], 8));
  return false;
}
function matchAt(bytes: Uint8Array, signature: number[], offset: number) {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}
