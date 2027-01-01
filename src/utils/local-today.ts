import "server-only";

import { cookies } from "next/headers";

import type { IsoDate } from "@/lib/types";

export const TIME_ZONE_COOKIE = "rr_tz";

/** Today's date in a time zone, or null if the zone isn't a valid IANA name. */
export function dateInZone(timeZone: string, now = new Date()): IsoDate | null {
  try {
    // en-CA formats as YYYY-MM-DD.
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return null;
  }
}

/**
 * The reader's local calendar date on the server, from the time zone their
 * browser records (TimeZoneCookie). Falls back to UTC.
 */
export async function localToday(now = new Date()): Promise<IsoDate> {
  const zone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  return (zone && zone.length <= 64 && dateInZone(zone, now)) || now.toISOString().slice(0, 10);
}

/** The reader's local hour (0 to 23) on the server; same zone and fallback as localToday. */
export async function localHour(now = new Date()): Promise<number> {
  const zone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  try {
    if (zone && zone.length <= 64)
      return Number(
        new Intl.DateTimeFormat("en-US", {
          timeZone: zone,
          hour: "numeric",
          hourCycle: "h23",
        }).format(now),
      );
  } catch {
    // Not a zone this runtime knows.
  }
  return now.getUTCHours();
}

/**
 * A converter from a timestamp to the reader's local calendar date (same zone
 * as localToday), for showing when a post or comment was written.
 */
export async function localDateOf(): Promise<(timestamp: string) => IsoDate> {
  const zone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  const valid = zone && zone.length <= 64 && dateInZone(zone) ? zone : null;
  return (timestamp) => {
    const at = new Date(timestamp);
    return (valid && dateInZone(valid, at)) || at.toISOString().slice(0, 10);
  };
}
