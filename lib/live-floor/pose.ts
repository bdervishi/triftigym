// Voluntary repetition counting (pose estimation): exercises, hint texts, consent version.
// The thresholds themselves live in the camera worker (live-floor-worker/pose.py).

export const POSE_CONSENT_VERSION = "2026-12";
export const EXERCISES = [
  { id: "squat", label: "Kniebeuge", joint: "Knie" },
  { id: "leg_press", label: "Beinpresse", joint: "Knie" },
  { id: "bench_press", label: "Bankdrücken", joint: "Ellbogen" },
  { id: "shoulder_press", label: "Schulterdrücken", joint: "Ellbogen" },
  { id: "biceps_curl", label: "Bizepscurl", joint: "Ellbogen" },
  { id: "row", label: "Rudern (Kabel/Maschine)", joint: "Ellbogen" },
  { id: "lat_pulldown", label: "Latzug", joint: "Ellbogen" },
] as const;
export type ExerciseId = (typeof EXERCISES)[number]["id"];
export const EXERCISE_IDS = EXERCISES.map(exercise => exercise.id) as [ExerciseId, ...ExerciseId[]];
export const exerciseLabel = (id: string) => EXERCISES.find(exercise => exercise.id === id)?.label ?? id;

export const HINT_KEYS = ["partial_range", "too_fast", "uneven"] as const;
export type HintKey = (typeof HINT_KEYS)[number];
export const HINT_TEXT: Record<HintKey, { short: string; tip: string }> = {
  partial_range: { short: "Bewegung unvollständig", tip: "Volle Bewegung: weiter beugen, dann ganz strecken." },
  too_fast: { short: "Zu schnell", tip: "Langsamer und kontrolliert, besonders beim Absenken." },
  uneven: { short: "Ungleichmässig", tip: "Beide Seiten gleichmässig belasten." },
};

export type PoseSession = {
  id: string; device_id: string | null; device_name: string; exercise: ExerciseId; status: "active" | "ended" | "expired";
  reps: number; hints: Partial<Record<HintKey, number>>; last_hint: HintKey | null; last_hint_at: string | null;
  started_at: string; ended_at: string | null;
};

/** Suggests the exercise from the device name; null for cardio machines (nothing to count there). */
export function suggestExercise(name: string, category: string): ExerciseId | null {
  const text = `${name} ${category}`.toLowerCase();
  if (/(cardio|ausdauer|laufband|bike|crosstrainer|stepper|rudergerät|ergometer)/.test(text)) return null;
  if (/beinpresse|leg press/.test(text)) return "leg_press";
  if (/bank|bench|brustpresse/.test(text)) return "bench_press";
  if (/schulter|shoulder/.test(text)) return "shoulder_press";
  if (/latzug|lat /.test(text)) return "lat_pulldown";
  if (/rudern|row/.test(text)) return "row";
  if (/curl|bizeps/.test(text)) return "biceps_curl";
  if (/kniebeuge|squat|rack/.test(text)) return "squat";
  return "squat";
}

export function hintTotal(hints: Partial<Record<HintKey, number>> | null | undefined) {
  return HINT_KEYS.reduce((sum, key) => sum + (hints?.[key] ?? 0), 0);
}
