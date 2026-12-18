import { exerciseLabel } from "@/lib/live-floor/pose";
import { STRAVA_TIME_ZONE } from "@/lib/strava/config";

/** Row as returned by the database function strava_pending_trainings. */
export type StravaPendingRow = {
  id: string;
  checked_in_at: string;
  checked_out_at: string;
  gym_name: string;
  gym_city: string | null;
  sets: Array<{ exercise: string; reps: number; started_at: string; ended_at: string }> | null;
};

/** Local wall-clock time without offset, as Strava expects for start_date_local. */
export function localDateTime(iso: string, timeZone = STRAVA_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}`;
}

/**
 * Form fields for POST /activities (a manual activity). Strava has no field for repetitions, so the camera coach
 * sets go into the description. No calories, heart rate or distance: Gymora does not measure them.
 */
export function toStravaActivity(row: StravaPendingRow, onlyMe: boolean): Record<string, string> {
  const seconds = Math.max(60, Math.round((Date.parse(row.checked_out_at) - Date.parse(row.checked_in_at)) / 1000));
  const place = [row.gym_name, row.gym_city].filter(Boolean).join(", ");
  const sets = (row.sets ?? []).filter(set => set.reps > 0).map(set => `${exerciseLabel(set.exercise)} ${set.reps} Wdh.`);
  const description = [place, ...(sets.length ? [`Kamera-Coach: ${sets.join(", ")}`] : []), "Eingetragen von Gymora"].join("\n");
  return {
    name: `Training bei ${row.gym_name}`,
    sport_type: "WeightTraining",
    start_date_local: localDateTime(row.checked_in_at),
    elapsed_time: String(seconds),
    description,
    trainer: "1",
    ...(onlyMe ? { visibility: "only_me" } : {}),
  };
}
