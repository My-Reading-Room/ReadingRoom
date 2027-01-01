import "server-only";

import { cookies } from "next/headers";

import { surroundingsAt, type Surroundings } from "@/lib/surroundings";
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

/** The reader's time of day and season on the server; same zone and fallback as localToday. */
export async function localSurroundings(now = new Date()): Promise<Surroundings> {
  const zone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  return surroundingsAt(now, zone && zone.length <= 64 ? zone : "UTC");
}

/** A converter from a timestamp to the reader's local date and HH:MM (same zone as localToday). */
export async function localClockOf(): Promise<
  (timestamp: string) => { date: IsoDate; time: string }
> {
  const zone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  const timeZone = zone && zone.length <= 64 && dateInZone(zone) ? zone : "UTC";
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return (timestamp) => {
    const at = new Date(timestamp);
    return { date: dateInZone(timeZone, at)!, time: clock.format(at) };
  };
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
