"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { usePresentation } from "@/components/presentation-context";
import { Card } from "@/components/portal/ui";
import { formatDate, formatMoney } from "@/lib/portal/format";
import { DELETE_CONFIRMATION, normaliseConfirmation } from "@/lib/account";
import { OPERATOR } from "@/lib/legal";

type Balance = { currency: string; amount: number };
type Status = {
  available: boolean;
  can_delete?: boolean;
  open_training?: boolean;
  balances?: Balance[];
  membership?: { status: string; current_period_end: string | null } | null;
};

const ERRORS: Record<string, string> = {
  invalid_origin: "Anfrage abgelehnt. Bitte Seite neu laden.",
  unauthorized: "Bitte melde dich erneut an.",
  confirmation_required: `Bitte tippe ${DELETE_CONFIRMATION} zur Bestätigung.`,
  forfeit_required: "Bitte bestätige, dass dein Guthaben verfällt.",
  role_not_supported: "Konten von Studio-Inhabern, Studio-Teams und Admins löscht ein Gymora-Admin.",
  subscription_failed: "Dein Abo konnte bei Stripe nicht beendet werden. Es wurde nichts gelöscht. Bitte später nochmals versuchen.",
  login_not_removed: "Deine Daten sind gelöscht, aber das Login konnte nicht entfernt werden. Bitte nochmals auf «Konto endgültig löschen» tippen.",
  not_available: "Das Löschen ist noch nicht eingerichtet.",
};

const DEMO: Status = { available: true, can_delete: true, open_training: false, balances: [{ currency: "CHF", amount: 15 }], membership: { status: "active", current_period_end: "2027-01-10T00:00:00Z" } };
const money = (balances: Balance[]) => balances.map(b => formatMoney(b.amount, b.currency)).join(" und ");

/** Member profile: delete the Gymora account (required by Google Play and the App Store). */
export function AccountDeleteCard() {
  const presenting = usePresentation();
  const [live, setLive] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [forfeit, setForfeit] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const status = presenting ? DEMO : live;

  useEffect(() => {
    if (presenting) return;
    void (async () => {
      try {
        const response = await fetch("/api/account", { cache: "no-store" });
        const body = await response.json().catch(() => ({}));
        if (response.ok) setLive(body as Status);
        else setError(ERRORS[body.error] ?? "Status konnte nicht geladen werden.");
      } catch { setError("Status konnte nicht geladen werden."); }
    })();
  }, [presenting]);

  if (!presenting && live && !live.available) return null;
  const balances = status?.balances ?? [];
  const membership = status?.membership ?? null;
  const confirmed = normaliseConfirmation(confirmation) === DELETE_CONFIRMATION && (balances.length === 0 || forfeit);

  async function remove() {
    setBusy(true); setError(""); setMessage("");
    try {
      if (presenting) { setMessage("Vorführung: Es wurde nichts gelöscht."); return; }
      const response = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: confirmation, forfeit }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { setError(ERRORS[body.error] ?? "Das hat nicht geklappt. Es wurde nichts gelöscht. Bitte später nochmals versuchen."); return; }
      const params = new URLSearchParams({ geloescht: "1" });
      if (body.membership_ends_at) params.set("abo_bis", String(body.membership_ends_at).slice(0, 10));
      window.location.assign(`/konto-loeschen?${params}`);
    } catch { setError("Keine Verbindung. Es wurde nichts gelöscht."); } finally { setBusy(false); }
  }

  return <Card title={<><Trash2 size={17} aria-hidden="true" /> Konto löschen</>}>
    <div className="pc-consent" id="konto-loeschen">
      {!status && !error && <p className="ui-muted">Status wird geladen …</p>}
      {status?.can_delete === false && <p>Konten von Studio-Inhabern, Studio-Teams und Admins löscht ein Gymora-Admin, weil daran Aufgaben für andere hängen. Bitte schreib an {OPERATOR.email ?? "die Adresse im Datenschutzhinweis"}.</p>}
      {status?.can_delete && <>
        <p>Du kannst dein Gymora-Konto jederzeit selbst löschen. Das lässt sich nicht rückgängig machen.</p>
        {membership && <p className="ui-muted">Möchtest du nur dein Abo beenden? Das geht ohne Löschung über <a href="#abo">Abo verwalten</a> auf dieser Seite; dein Konto und dein Verlauf bleiben dann erhalten.</p>}
        <ul>
          <li><b>Gelöscht werden</b> dein Name, deine E-Mail-Adresse und dein Login, deine Einwilligungen (Kamera-Coach, Trainings-Export), die Verbindung zu Strava, deine Mitteilungen, Trainingsserien und Standortangaben aus deinen Check-ins.</li>
          <li><b>Aufbewahrt ohne Name und E-Mail</b> werden dein Abo, deine Trainingszeiten und Rewards, soweit Trifti sie für die Buchhaltung und gesetzliche Aufbewahrungspflichten braucht.</li>
          {membership && <li><b>Dein Abo</b> {membership.current_period_end ? `läuft bis ${formatDate(membership.current_period_end)}` : "läuft bis zum Ende der bezahlten Periode"} und wird nicht verlängert. Nutzen kannst du es nach der Löschung nicht mehr.</li>}
          {status.open_training && <li><b>Dein laufendes Training</b> endet ohne Reward.</li>}
          {balances.length > 0 && <li><b>Dein Guthaben von {money(balances)}</b> verfällt mit der Löschung.</li>}
          <li><b>Schon eingetragene Trainings</b> in Apple Health, Health Connect oder Strava bleiben dort, bis du sie dort löschst.</li>
        </ul>
        {!open && <p><button type="button" className="ui-btn ui-btn-danger" onClick={() => setOpen(true)}>Konto löschen …</button></p>}
        {open && <>
          {balances.length > 0 && <label className="pc-check"><input type="checkbox" checked={forfeit} onChange={event => setForfeit(event.target.checked)} /> Ich weiss, dass mein Guthaben von {money(balances)} mit der Löschung verfällt.</label>}
          <label className="pc-confirm">Zur Bestätigung {DELETE_CONFIRMATION} eintippen
            <input value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} />
          </label>
          <p><button type="button" className="ui-btn ui-btn-danger" disabled={!confirmed || busy} onClick={() => void remove()}>{busy ? "Wird gelöscht …" : "Konto endgültig löschen"}</button>{" "}
            <button type="button" className="pc-link" disabled={busy} onClick={() => { setOpen(false); setConfirmation(""); setForfeit(false); setError(""); }}>Abbrechen</button></p>
        </>}
      </>}
      {message && <p role="status">{message}</p>}
      {error && <p className="pc-error" role="alert">{error}</p>}
    </div>
  </Card>;
}
