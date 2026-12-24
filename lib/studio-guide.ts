/** Content of the interactive guide for partner studios (/partners/anleitung). Studios are addressed with Sie. */

export type GuideStep = { id: string; title: string; text: string[]; link?: { href: string; label: string }; tablet?: boolean };

export const GUIDE_STEPS: GuideStep[] = [
  { id: "bewerben", title: "Bewerben", text: [
    "Erstellen Sie ein Konto, bestätigen Sie Ihre E-Mail-Adresse und füllen Sie das Formular in drei kurzen Schritten aus: Unternehmen, Standort, Prüfen.",
    "Den Eingang bestätigen wir per E-Mail.",
  ], link: { href: "/partners/onboarding", label: "Zur Bewerbung" } },
  { id: "freigabe", title: "Freigabe abwarten", text: [
    "Wir prüfen die Angaben persönlich und klären mit Ihnen die Konditionen.",
    "Nach der Freigabe erhalten Sie eine E-Mail, und Ihr Studio-Portal ist offen. Sie melden sich mit derselben E-Mail-Adresse an.",
  ], link: { href: "/partners/onboarding", label: "Stand der Bewerbung ansehen" } },
  { id: "profil", title: "Profil ergänzen", text: [
    "Tragen Sie unter «Gym-Profil» Beschreibung, Telefon und Öffnungszeiten ein. Dazu kommen bis zu 8 Fotos und die Ausstattung.",
    "Mitglieder sehen Ihre Angaben sofort.",
  ], link: { href: "/gym/profile", label: "Gym-Profil öffnen" } },
  { id: "code", title: "QR-Code am Empfang anzeigen", text: [
    "Öffnen Sie diesen Schritt auf dem Tablet, das am Empfang steht. Melden Sie sich an, wählen Sie unter «QR-Check-in» den Standort und tippen Sie auf «Anzeige starten».",
    "Mit «Vollbild» ist nur noch der Code zu sehen. Er wechselt jede Minute von selbst.",
  ], link: { href: "/gym/qr", label: "QR-Check-in öffnen" } },
  { id: "tablet", title: "Tablet sichern", tablet: true, text: [
    "Lassen Sie das Tablet am Strom. Beschränken Sie es auf die QR-Seite, denn es ist mit Ihrem Studio-Konto angemeldet.",
  ] },
];

export type Tablet = "ipad" | "android";
export const TABLET_LOCK: Record<Tablet, { label: string; steps: string[]; note: string; link?: { href: string; label: string } }> = {
  ipad: { label: "iPad", steps: [
    "In den Einstellungen unter «Bedienungshilfen» den «Geführten Zugriff» einschalten und einen Code festlegen.",
    "Die QR-Seite öffnen und dreimal schnell die Home-Taste drücken, bei Modellen ohne Home-Taste die obere Taste.",
    "Auf «Starten» tippen. Beenden lässt es sich nur mit dem Code.",
  ], note: "Je nach iPadOS-Version heissen die Punkte leicht anders." },
  android: { label: "Android", steps: [
    "In den Einstellungen im Bereich Sicherheit die App-Fixierung einschalten, manchmal «App anheften» genannt.",
    "Festlegen, dass zum Lösen die PIN nötig ist.",
    "Die QR-Seite öffnen, in der Übersicht der offenen Apps auf das Symbol des Browsers tippen und die App fixieren.",
  ], note: "Die Bezeichnungen hängen vom Hersteller ab.", link: { href: "https://support.google.com/android/answer/9455138?hl=de", label: "Hilfe von Google" } },
};

export type DemoScene = { title: string; text: string; action: string | null };
/** One visit from arriving to the entry in the portal. */
export const DEMO_SCENES: DemoScene[] = [
  { title: "Das Mitglied kommt an", text: "Es hält die Handykamera auf den Code am Empfang. Sie müssen nichts tun.", action: "Code scannen" },
  { title: "Gymora öffnet sich auf dem Handy", text: "Der Code ist schon eingesetzt. Ein Tippen genügt.", action: "Einchecken" },
  { title: "Das Training läuft", text: "Im Portal sehen Sie den Besuch ab jetzt unter «Check-ins».", action: "Training vorspulen" },
  { title: "Das Mitglied geht", text: "Auf dem Tablet steht inzwischen ein neuer Code. Das Mitglied scannt ihn beim Gehen.", action: "Code noch einmal scannen" },
  { title: "Auschecken", text: "Erst damit zählt der Besuch für die Abrechnung, sofern die Mindestdauer des Abos erreicht ist.", action: "Auschecken" },
  { title: "Der Besuch steht im Portal", text: "Mit Dauer und ohne Kontaktdaten des Mitglieds. Pro Mitglied und Tag zählt ein Besuch.", action: null },
];

export const GUIDE_HELP: { id: string; question: string; answer: string[] }[] = [
  { id: "kein-code", question: "Auf dem Tablet ist kein Code", answer: [
    "Prüfen Sie das WLAN. Sobald die Verbindung steht, kommt der Code von selbst zurück.",
    "Nach einem Neustart öffnen Sie die Seite «QR-Check-in» wieder. Die Anzeige läuft dann von selbst weiter.",
  ] },
  { id: "abgelaufen", question: "«Dieser Code ist ungültig oder abgelaufen»", answer: [
    "Das Mitglied scannt den Code auf dem Tablet neu. Ein Foto des Codes gilt nur wenige Minuten.",
  ] },
  { id: "scannt-nicht", question: "Die Handykamera erkennt den Code nicht", answer: [
    "Unter dem QR-Code steht ein Kurzcode. Das Mitglied tippt ihn in der Gymora-App ein.",
  ] },
  { id: "kein-abo", question: "«Du hast keine aktive Mitgliedschaft»", answer: [
    "Das Mitglied prüft sein Abo in der App unter «Home». Ohne aktives Abo ist kein Check-in möglich.",
  ] },
  { id: "vergessen", question: "Jemand hat das Auschecken vergessen", answer: [
    "Das Training endet nach 5 Stunden von selbst. Es zählt nicht für die Abrechnung.",
  ] },
  { id: "team", question: "Jemand im Team braucht Zugang", answer: [
    "Die Person erstellt ein Konto auf gymora.ch. Sie schicken uns deren E-Mail-Adresse, und wir schalten sie frei.",
    "Sie hat dann denselben Zugang wie Sie, auch zu den Auszahlungen.",
  ] },
];

export type GuideProgress = { done: string[]; tablet: Tablet };
export const EMPTY_PROGRESS: GuideProgress = { done: [], tablet: "ipad" };

/** Progress kept on the device; anything unreadable or outdated starts afresh. */
export function readProgress(raw: string | null): GuideProgress {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<GuideProgress> | null;
    const done = Array.isArray(value?.done) ? GUIDE_STEPS.map(step => step.id).filter(id => value.done!.includes(id)) : [];
    return { done, tablet: value?.tablet === "android" ? "android" : "ipad" };
  } catch { return EMPTY_PROGRESS; }
}

/** The first step that is not ticked off yet, null once all are done. */
export const nextStep = (done: string[]) => GUIDE_STEPS.find(step => !done.includes(step.id))?.id ?? null;
