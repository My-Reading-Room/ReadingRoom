// What it is like outside for the reader: the time of day and the season of the
// year, from their clock and time zone alone (no location, no permission).
// The drawings, the shelf's ornaments and the wall colour follow it.
import { timeBucket, type TimeOfDayId } from "./reading-habits";

export type YearSeason = "winter" | "spring" | "summer" | "fall";
/** season is null near the equator, where the year has no such four parts. */
export type Surroundings = { time: TimeOfDayId; season: YearSeason | null };

// A time zone names a city, which is enough to tell which half of the world it
// is in. Zones not listed here are treated as northern.
const SOUTHERN = new Set(
  (
    "Africa/Johannesburg Africa/Maseru Africa/Mbabane Africa/Gaborone Africa/Windhoek Africa/Maputo " +
    "America/Asuncion America/Buenos_Aires America/Cordoba America/Montevideo America/Punta_Arenas " +
    "America/Coyhaique America/Santiago America/Sao_Paulo America/Campo_Grande Atlantic/Stanley " +
    "Atlantic/South_Georgia Atlantic/Tristan_da_Cunha Indian/Kerguelen Pacific/Auckland " +
    "Pacific/Chatham Pacific/Norfolk Pacific/Easter Pacific/Pitcairn NZ NZ-CHAT"
  ).split(" "),
);
const TROPICAL = new Set(
  (
    "America/Araguaina America/Aruba America/Bahia America/Barbados America/Belem America/Belize " +
    "America/Boa_Vista America/Bogota America/Cancun America/Caracas America/Cayenne " +
    "America/Costa_Rica America/Cuiaba America/Curacao America/El_Salvador America/Eirunepe " +
    "America/Fortaleza America/Guatemala America/Guayaquil America/Guyana America/Jamaica " +
    "America/La_Paz America/Lima America/Maceio America/Managua America/Manaus America/Martinique " +
    "America/Merida America/Noronha America/Panama America/Paramaribo America/Port-au-Prince " +
    "America/Port_of_Spain America/Porto_Velho America/Puerto_Rico America/Recife " +
    "America/Rio_Branco America/Santarem America/Santo_Domingo America/Tegucigalpa " +
    "Asia/Bangkok Asia/Brunei Asia/Calcutta Asia/Colombo Asia/Dili Asia/Ho_Chi_Minh Asia/Jakarta " +
    "Asia/Jayapura Asia/Kolkata Asia/Kuala_Lumpur Asia/Kuching Asia/Makassar Asia/Manila " +
    "Asia/Phnom_Penh Asia/Pontianak Asia/Rangoon Asia/Saigon Asia/Singapore Asia/Vientiane " +
    "Asia/Yangon Atlantic/Cape_Verde Atlantic/St_Helena Australia/Darwin Indian/Antananarivo " +
    "Indian/Chagos Indian/Christmas Indian/Cocos Indian/Comoro Indian/Mahe Indian/Maldives " +
    "Indian/Mauritius Indian/Mayotte Indian/Reunion Singapore Jamaica"
  ).split(" "),
);
const AFRICA_TEMPERATE =
  /^Africa\/(Algiers|Cairo|Casablanca|Ceuta|El_Aaiun|Tripoli|Tunis|Johannesburg|Maseru|Mbabane|Gaborone|Windhoek|Maputo)$/;

function partOfWorld(zone: string): "north" | "south" | "tropics" {
  if (SOUTHERN.has(zone) || /^America\/Argentina\//.test(zone)) return "south";
  if (TROPICAL.has(zone)) return "tropics";
  if (/^(Australia|Antarctica)\//.test(zone)) return "south";
  // Every other Pacific island with its own zone, and the rest of Africa, is tropical.
  if (/^Pacific\//.test(zone)) return "tropics";
  if (/^Africa\//.test(zone) && !AFRICA_TEMPERATE.test(zone)) return "tropics";
  return "north";
}

const NORTH: YearSeason[] = ["winter", "spring", "summer", "fall"];

/** Seasons by whole months: December to February is winter in the north, summer in the south. */
export function yearSeason(month: number, zone: string): YearSeason | null {
  const part = partOfWorld(zone);
  if (part === "tropics") return null;
  return NORTH[(Math.floor((month % 12) / 3) + (part === "south" ? 2 : 0)) % 4];
}

/** The surroundings at a moment in a time zone; UTC if the zone isn't one this runtime knows. */
export function surroundingsAt(now: Date, zone: string): Surroundings {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      month: "numeric",
      hour: "numeric",
      hourCycle: "h23",
    }).formatToParts(now);
  } catch {
    return surroundingsAt(now, "UTC");
  }
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { time: timeBucket(part("hour") * 60), season: yearSeason(part("month"), zone) };
}
