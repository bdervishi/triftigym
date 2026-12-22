/**
 * Fictional sample data for the admin-only presentation mode ("Vorführung").
 * Shapes mirror /api/portal (see lib/portal/views.ts) and /api/portal/summary, so the
 * presentation uses exactly the same views as live data. Nothing here is real or written anywhere.
 * Payouts stay empty on purpose: gym compensation is not decided, so the presentation shows no amounts.
 */
import type { GymPage } from "@/lib/domain/gym-page";
import { portalViews, type PortalArea } from "@/lib/portal/views";

type Row = Record<string, unknown>;
export type DemoSection = { title: string; rows: Row[]; note?: string; limit?: number };

const DAY = 86_400_000;
const MINUTE = 60_000;

function build() {
  let seed = 20_251;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  // Random UUID-shaped ids, so short ids ("#3F9A2C") differ in the views; the prefix is only for readability here.
  const id = (_kind: string) => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(random() * 16).toString(16));
  const now = Date.now();
  const at = (days: number, minutes = 0) => new Date(now - days * DAY - minutes * MINUTE).toISOString();
  const atHour = (days: number, hour: number, minute = 0) => { const value = new Date(now - days * DAY); value.setHours(hour, minute, 0, 0); return value.toISOString(); };

  const firstNames = ["Lena", "Noah", "Mia", "Luca", "Sofia", "Elias", "Lea", "Jonas", "Nina", "David", "Laura", "Tim", "Sara", "Marco", "Anna", "Nico", "Julia", "Fabio", "Chiara", "Yannick"];
  const owner = { id: id("user"), full_name: "Max Muster", email: "max.muster@beispiel.example", role: "gym_owner", locale: "de-CH", created_at: at(88) };
  const manager = { id: id("user"), full_name: "Sara Beispiel", email: "sara.beispiel@beispiel.example", role: "gym_manager", locale: "de-CH", created_at: at(41) };
  const admin = { id: id("user"), full_name: "Gymora-Team", email: "team@beispiel.example", role: "platform_admin", locale: "de-CH", created_at: at(120) };
  const members = Array.from({ length: 36 }, (_, index) => {
    const first = firstNames[index % firstNames.length];
    const initial = "BKMSWFHRGT"[index % 10];
    return { id: id("user"), full_name: `${first} ${initial}.`, email: `${first.toLowerCase()}.${initial.toLowerCase()}${index}@beispiel.example`, role: "member", locale: "de-CH", created_at: at(4 + Math.floor(random() * 80)) };
  });
  const me = members[0];
  me.full_name = "Lena Muster"; me.email = "lena.muster@beispiel.example"; me.created_at = at(64);
  const profiles = [admin, owner, manager, ...members];

  const gymDefs = [
    ["Musterstudio Zürich", "Zürich", "8004", "Beispielstrasse 12", "approved", owner],
    ["Musterstudio Baden", "Baden", "5400", "Musterweg 3", "approved", null],
    ["Beispiel-Boulderhalle", "Winterthur", "8400", "Hallenstrasse 7", "approved", null],
    ["Fitness Beispiel", "Aarau", "5000", "Bahnhofplatz 1", "approved", null],
    ["Studio Muster", "Uster", "8610", "Seestrasse 20", "under_review", null],
    ["Beispiel Gym", "Wettingen", "5430", "Landstrasse 5", "pending", null],
  ] as const;
  const gyms = gymDefs.map(([name, city, postal_code, address, status, gymOwner], index) => ({
    id: id("gym"), name, city, postal_code, address, status, owner_id: gymOwner?.id ?? null,
    description: `${name}: Beispielbeschreibung für die Vorführung.`, created_at: at(100 - index * 12),
    profiles: gymOwner ? { full_name: gymOwner.full_name, email: gymOwner.email } : null,
  }));
  const locations = gyms.map(gym => ({ id: id("loc"), gym_id: gym.id, name: "Hauptstandort", city: gym.city }));
  const approved = gyms.filter(gym => gym.status === "approved");
  const home = gyms[0];

  const plan = { id: id("plan"), name: "Beispieltarif", description: "Beispieltarif für die Vorführung: CHF 5 Reward pro Training.", price: 150, currency: "CHF", reward_per_visit: 5, max_reward: 150, minimum_session_minutes: 45, max_daily_reward: 1, active: true, stripe_price_id: null, created_at: at(110), updated_at: at(9) };
  const planFlex = { ...plan, id: id("plan"), name: "Beispieltarif Flex", description: "Zweiter Beispieltarif, noch ohne Stripe-Preis.", price: 99, reward_per_visit: 3, max_reward: 90, minimum_session_minutes: 40, active: false, updated_at: at(30) };
  const plans = [plan, planFlex];
  const memberships = members.slice(0, 24).map((member, index) => ({
    id: id("ms"), user_id: member.id, status: index % 11 === 3 ? "past_due" : "active", current_period_start: at(12), current_period_end: at(-18), started_at: member.created_at, created_at: member.created_at,
    membership_plans: { name: plan.name, price: plan.price, currency: plan.currency, reward_per_visit: plan.reward_per_visit, max_reward: plan.max_reward, minimum_session_minutes: plan.minimum_session_minutes },
  }));

  type Checkin = { id: string; user_id: string; gym_id: string; checked_in_at: string; checked_out_at: string | null; duration_minutes: number | null; status: string; fraud_status: string; created_at: string; gyms: { name: string; city: string }; gym_locations: { name: string; city: string } };
  const checkins: Checkin[] = [];
  const addCheckin = (userId: string, gym: (typeof gyms)[number], inAt: string, status: string, duration: number | null) => {
    const location = locations[gyms.indexOf(gym)];
    checkins.push({
      id: id("ci"), user_id: userId, gym_id: gym.id, checked_in_at: inAt, created_at: inAt, status,
      checked_out_at: status === "checked_out" && duration ? new Date(Date.parse(inAt) + duration * MINUTE).toISOString() : null,
      duration_minutes: status === "checked_out" ? duration : null, fraud_status: "clear",
      gyms: { name: gym.name, city: gym.city }, gym_locations: { name: location.name, city: location.city },
    });
  };
  const peakHour = () => pick([6, 7, 7, 8, 12, 12, 17, 17, 18, 18, 18, 19, 19, 20]);
  for (let index = 0; index < 190; index++) {
    const daysAgo = Math.floor(random() * 30) + 1;
    const gym = random() < 0.5 ? home : pick(approved);
    const inAt = atHour(daysAgo, peakHour(), Math.floor(random() * 60));
    const duration = 30 + Math.floor(random() * 65);
    addCheckin(pick(members.slice(1, 24)).id, gym, inAt, index % 37 === 5 ? "cancelled" : "checked_out", duration);
  }
  // Today: some finished visits and a few people training right now at the sample studio.
  const minutesToday = Math.max(60, Math.floor((now - new Date(new Date(now).setHours(0, 0, 0, 0)).getTime()) / MINUTE));
  for (let index = 0; index < 4; index++) addCheckin(members[2 + index].id, home, at(0, Math.min(minutesToday - 5, 90 + index * 55)), "checked_out", 50 + index * 6);
  for (let index = 0; index < 3; index++) addCheckin(members[8 + index].id, home, at(0, Math.min(minutesToday - 1, 14 + index * 19)), "checked_in", null);
  // The sample member: regular visits over the last weeks.
  [1, 3, 6, 8, 10, 13, 15, 17, 20, 23, 27].forEach((daysAgo, index) => addCheckin(me.id, index % 3 ? home : gyms[1], atHour(daysAgo, 18, (index * 13) % 50), "checked_out", 48 + (index * 7) % 30));
  checkins.sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at));
  const flagged = checkins.filter(row => row.status === "checked_out" && row.user_id !== me.id).slice(5, 7);
  flagged.forEach(row => { row.fraud_status = "flagged"; });

  const rewards = checkins.filter(row => row.status === "checked_out").map(row => {
    const recent = now - Date.parse(row.checked_in_at) < DAY;
    const member = profiles.find(profile => profile.id === row.user_id);
    return {
      id: id("rw"), user_id: row.user_id, checkin_id: row.id, reward_date: row.checked_in_at.slice(0, 10), amount: 5, currency: "CHF", created_at: row.checked_in_at,
      status: row.fraud_status === "flagged" ? "held" : (row.duration_minutes ?? 0) < 45 ? "cancelled" : recent ? "pending" : "available",
      profiles: member ? { full_name: member.full_name, email: member.email } : null,
    };
  });

  const applications = [
    ["Studio Muster", "Pia Beispiel", "Uster", "Fitnessstudio", "reviewing", 2],
    ["Beispiel Gym", "Tom Muster", "Wettingen", "Fitnessstudio", "new", 1],
    ["Muster Kraftraum", "Ines Beispiel", "Bülach", "Boutique-Studio", "new", 4],
    ["Beispiel-Boulderhalle", "Luc Muster", "Winterthur", "Boulderhalle", "accepted", 26],
  ] as const;
  const partnerApplications = applications.map(([gym_name, contact_name, city, gym_type, status, daysAgo], index) => ({
    id: id("app"), gym_name, contact_name, city, gym_type, status, created_at: at(daysAgo, 60 * index),
    email: `${contact_name.split(" ")[0].toLowerCase()}@beispiel.example`, phone: `+41 79 000 00 0${index + 1}`,
    message: "Beispielnachricht: Wir möchten mehr über Gymora erfahren.", company_name: `${gym_name} GmbH`, address: "Beispielstrasse 1", postal_code: "8000",
  }));

  const person = (member: { full_name: string; email: string }) => ({ full_name: member.full_name, email: member.email });
  const fraud = [
    { type: "qr_reuse", severity: "high", status: "open", member: members[6], daysAgo: 1 },
    { type: "short_session_pattern", severity: "low", status: "reviewing", member: members[12], daysAgo: 3 },
    { type: "duplicate_device", severity: "medium", status: "resolved", member: members[17], daysAgo: 9 },
  ].map(item => ({ id: id("fr"), type: item.type, severity: item.severity, status: item.status, created_at: at(item.daysAgo, 120), metadata: { hinweis: "Beispielfall" }, profiles: person(item.member) }));

  const stripeEvents = ["customer.subscription.created", "invoice.paid", "invoice.paid", "customer.subscription.updated", "invoice.payment_failed", "invoice.paid"].map((type, index) => ({
    id: id("evt"), event_id: `evt_beispiel_${String(index + 1).padStart(3, "0")}`, type, status: "processed", processed_at: at(index, 30 + index * 70), created_at: at(index, 30 + index * 70),
  }));

  const audit = [
    ["partner_application.submitted", "partner_application", 0], ["checkin.created", "checkin", 0], ["plan.updated", "membership_plan", 1], ["member.invited", "profile", 2],
    ["partner_application.reviewed", "partner_application", 3], ["checkin.expired", "checkin", 4], ["gym.onboarded", "gym", 6], ["reward.cancelled", "reward", 8],
  ].map(([action, entity_type, daysAgo], index) => ({ id: id("log"), action, entity_type, entity_id: id("obj"), created_at: at(Number(daysAgo), 45 + index * 37), profiles: index % 3 === 1 ? null : { full_name: admin.full_name } }));

  const staff = [owner, manager].map(user => ({ id: id("staff"), role: user.role, created_at: user.created_at, user_id: user.id, gym_id: home.id, gyms: { name: home.name }, profiles: person(user) }));

  return { now, me, profiles, members, gyms, approved, home, plans, memberships, checkins, rewards, partnerApplications, fraud, stripeEvents, audit, staff };
}

let cache: ReturnType<typeof build> | null = null;
/** Rebuilt every few minutes so relative times ("vor 12 Min.") stay plausible during a long presentation. */
function demo() {
  if (!cache || Date.now() - cache.now > 10 * MINUTE) cache = build();
  return cache;
}

/** Sample studio page for the presentation; without photos, because there is no real studio to show. */
export function demoGymPage(id: string): GymPage | null {
  const gym = demo().approved.find(row => row.id === id);
  if (!gym) return null;
  return {
    id, name: gym.name, description: gym.description, address: gym.address, postalCode: gym.postal_code, city: gym.city, phone: "", website: "",
    openingHours: { mon: "06:00-22:00", tue: "06:00-22:00", wed: "06:00-22:00", thu: "06:00-22:00", fri: "06:00-21:00", sat: "08:00-18:00", sun: "09:00-17:00" },
    amenities: ["free_weights", "machines", "cardio", "functional", "showers", "lockers", "parking"], photos: [], devices: [{ category: "Kraft", count: 14 }, { category: "Cardio", count: 9 }],
  };
}

const omit = <T extends Row>(row: T, ...keys: string[]) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));

export function demoSection(area: PortalArea, section: string): DemoSection | null {
  const view = Object.hasOwn(portalViews[area], section) ? portalViews[area][section] : null;
  if (!view) return null;
  const d = demo();
  const homeCheckins = d.checkins.filter(row => row.gym_id === d.home.id);
  const rowsByArea: Record<PortalArea, Record<string, () => Row[]>> = {
    member: {
      overview: () => d.memberships.filter(row => row.user_id === d.me.id),
      gyms: () => d.approved.map(gym => omit(gym, "profiles", "owner_id", "status")),
      activity: () => d.checkins.filter(row => row.user_id === d.me.id).map(row => omit(row, "fraud_status", "user_id", "gym_id")),
      rewards: () => d.rewards.filter(row => row.user_id === d.me.id).map(row => omit(row, "profiles", "user_id", "checkin_id")),
      profile: () => [omit(d.me, "role")],
    },
    gym: {
      overview: () => [d.home],
      profile: () => [omit(d.home, "profiles", "owner_id")],
      checkins: () => homeCheckins,
      members: () => homeCheckins,
      revenue: () => [],
      payouts: () => [],
      settings: () => d.staff,
    },
    admin: {
      overview: () => d.partnerApplications,
      applications: () => d.partnerApplications,
      gyms: () => d.gyms.map(gym => omit(gym, "owner_id")),
      members: () => d.profiles.map(profile => ({ ...profile, memberships: d.memberships.filter(row => row.user_id === profile.id).map(row => ({ status: row.status, membership_plans: { name: row.membership_plans.name } })) })),
      memberships: () => d.plans,
      rewards: () => d.rewards.map(row => omit(row, "user_id", "checkin_id")),
      payments: () => d.stripeEvents,
      payouts: () => [],
      fraud: () => d.fraud,
      analytics: () => d.checkins.map(row => omit(row, "fraud_status", "user_id", "gym_locations")),
      settings: () => d.audit,
    },
  };
  const rows = rowsByArea[area][section]?.() ?? [];
  return { title: view.title, rows: rows.slice(0, view.limit ?? 200), note: view.note, limit: view.limit ?? 200 };
}

export function demoSummary(area: PortalArea): unknown {
  const d = demo();
  const since = d.now - 30 * DAY;
  const recent = d.checkins.filter(row => Date.parse(row.checked_in_at) >= since);
  if (area === "admin") return {
    gyms: d.gyms.map(gym => ({ id: gym.id, name: gym.name, city: gym.city, status: gym.status })),
    accountCount: d.profiles.length, memberCount: d.members.length,
    memberships: d.memberships.map(row => ({ id: row.id, status: row.status, membership_plans: { price: row.membership_plans.price, currency: row.membership_plans.currency } })),
    checkins: recent.map(row => ({ checked_in_at: row.checked_in_at, status: row.status, gym_id: row.gym_id, duration_minutes: row.duration_minutes })),
    rewards: d.rewards.filter(row => Date.parse(row.created_at) >= since).map(row => ({ amount: row.amount, status: row.status, reward_date: row.reward_date })),
    openFraud: d.fraud.filter(row => ["open", "reviewing"].includes(row.status)).length,
    applications: d.partnerApplications.filter(row => ["new", "reviewing"].includes(row.status)).map(row => ({ id: row.id, gym_name: row.gym_name, contact_name: row.contact_name, city: row.city, status: row.status, created_at: row.created_at })),
    audit: d.audit,
  };
  if (area === "gym") return {
    gyms: [{ id: d.home.id, name: d.home.name, city: d.home.city, status: d.home.status }],
    checkins: recent.filter(row => row.gym_id === d.home.id).map(row => ({ id: row.id, checked_in_at: row.checked_in_at, checked_out_at: row.checked_out_at, status: row.status, duration_minutes: row.duration_minutes, user_id: row.user_id, gym_id: row.gym_id, gym_locations: { name: row.gym_locations.name } })),
    payouts: [],
  };
  const membership = d.memberships.find(row => row.user_id === d.me.id) ?? null;
  // Earlier months are already deducted from the invoice, only the last 30 days are still open.
  const released = d.rewards.filter(row => row.user_id === d.me.id && row.status === "available");
  const isOpen = (row: { created_at: string }) => Date.parse(row.created_at) >= since;
  const total = (rows: typeof released) => rows.reduce((amount, row) => amount + row.amount, 0);
  const used = total(released.filter(row => !isOpen(row)));
  return {
    name: d.me.full_name,
    wallet: {
      balances: [{ currency: "CHF", amount: total(released.filter(isOpen)) }],
      deductions: used > 0 ? [{ id: "demo-deduction", amount: used, currency: "CHF", status: "applied", created_at: new Date(since).toISOString() }] : [],
      membership: membership && { renews_at: membership.current_period_end, ends_at: null, price: membership.membership_plans.price, currency: "CHF" },
    },
    membership: membership && { id: membership.id, status: membership.status, current_period_end: membership.current_period_end, membership_plans: membership.membership_plans },
    rewards: d.rewards.filter(row => row.user_id === d.me.id).map(row => ({ amount: row.amount, currency: row.currency, status: row.status, reward_date: row.reward_date })),
    checkins: d.checkins.filter(row => row.user_id === d.me.id).slice(0, 60).map(row => ({ id: row.id, checked_in_at: row.checked_in_at, checked_out_at: row.checked_out_at, status: row.status, duration_minutes: row.duration_minutes, gyms: row.gyms })),
  };
}
