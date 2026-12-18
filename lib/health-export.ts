// Training export to Apple Health (HealthKit) and Health Connect: consent version and the export format.
// Gymora only hands the member's own completed trainings to the Gymora app; the app writes them on the device.
// Nothing is read back from Apple Health or Health Connect.

export const HEALTH_EXPORT_CONSENT_VERSION = "2026-12";
export const HEALTH_EXPORT_PAGE_SIZE = 100;
export const HEALTH_EXPORT_MAX_PAGE_SIZE = 200;

/** Row as returned by the database function health_export_trainings. */
export type HealthExportRow = {
  id: string;
  checked_in_at: string;
  checked_out_at: string;
  duration_minutes: number | null;
  gym_name: string;
  gym_city: string | null;
};

/**
 * One training in the format the native modules write.
 * external_id is the duplicate key: HealthKit stores it in the workout metadata, Health Connect as clientRecordId.
 * activity is Gymora's own type; the native module maps it to a HealthKit and Health Connect activity type.
 * No calories, heart rate or distance: Gymora does not measure them.
 */
export type HealthExportTraining = {
  id: string;
  external_id: string;
  activity: "gym_training";
  title: string;
  start: string;
  end: string;
  duration_minutes: number;
  gym: { name: string; city: string | null };
};

export function toHealthExportTraining(row: HealthExportRow): HealthExportTraining {
  const start = new Date(row.checked_in_at).toISOString();
  const end = new Date(row.checked_out_at).toISOString();
  const minutes = row.duration_minutes ?? Math.max(0, Math.floor((Date.parse(end) - Date.parse(start)) / 60000));
  return {
    id: row.id,
    external_id: `gymora-checkin-${row.id}`,
    activity: "gym_training",
    title: `Training bei ${row.gym_name}`,
    start,
    end,
    duration_minutes: minutes,
    gym: { name: row.gym_name, city: row.gym_city },
  };
}

/**
 * Next page start for the app. The `since` filter is inclusive, so the next page starts at the end of the last
 * training and repeats it; the app skips ids it has already written. With fewer rows than asked there is no next page.
 */
export function nextSince(trainings: HealthExportTraining[], limit: number): string | null {
  if (trainings.length < limit || trainings.length === 0) return null;
  return trainings[trainings.length - 1].end;
}
