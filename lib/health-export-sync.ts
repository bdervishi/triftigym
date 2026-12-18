import type { HealthExportTraining } from "@/lib/health-export";
import type { SaveResult } from "@/lib/native/gymora-health";

// Moves the member's completed trainings from Gymora into Apple Health (later Health Connect), page by page.
// The cursor (end of the last written training) is kept per account on the device, so a second member
// signing in on the same phone starts from the beginning of their own history.

export type Page = { trainings: HealthExportTraining[]; next_since: string | null };
export type SyncOutcome =
  | { status: "done"; written: number }
  | { status: "consent_required"; written: number }
  | { status: "failed"; written: number; failedId: string; code: string };

export type SyncDeps = {
  /** Fetches one page; returns null when Gymora answers that the export is not allowed. */
  fetchPage: (since: string | null) => Promise<Page | null>;
  save: (trainings: HealthExportTraining[]) => Promise<SaveResult>;
  getCursor: () => string | null;
  setCursor: (value: string) => void;
  maxPages?: number;
};

export async function syncTrainings({ fetchPage, save, getCursor, setCursor, maxPages = 20 }: SyncDeps): Promise<SyncOutcome> {
  let written = 0;
  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    const since = getCursor();
    const page = await fetchPage(since);
    if (!page) return { status: "consent_required", written };
    if (page.trainings.length === 0) return { status: "done", written };
    const result = await save(page.trainings);
    const done = new Set([...result.saved, ...result.skipped]);
    let cursor = since;
    for (const training of page.trainings) {
      if (!done.has(training.id)) {
        if (cursor && cursor !== since) setCursor(cursor);
        const failure = result.failed.find(item => item.id === training.id);
        return { status: "failed", written, failedId: training.id, code: failure?.code ?? "not_saved" };
      }
      // A training from an earlier page repeats here because `since` is inclusive; count it only once.
      if (!since || training.end > since) written += 1;
      cursor = training.end;
    }
    if (cursor && cursor !== since) setCursor(cursor);
    // Done when the server has no further page, or when a full page did not move the cursor. The latter needs
    // a whole page (100) of one member's trainings ending at the same instant; each checkout has its own time.
    if (!page.next_since || cursor === since) return { status: "done", written };
  }
  return { status: "done", written };
}

export const cursorKey = (account: string) => `gymora.healthExport.cursor.${account}`;
