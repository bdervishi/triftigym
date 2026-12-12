/** What each live portal section reads. Row access is enforced by RLS plus the filters in /api/portal. */
export type PortalArea = "member" | "gym" | "admin";
export type PortalView = { table: string; select: string; title: string; owner?: string; note?: string; limit?: number };

const checkinCore = "checked_in_at,checked_out_at,status,duration_minutes,fraud_status,user_id,gyms(name,city),gym_locations(name,city)";
const payoutCore = "period_start,period_end,gross_member_revenue,rewards_amount,platform_fee,amount,currency,status,gyms(name)";

export const portalViews: Record<PortalArea, Record<string, PortalView>> = {
  member: {
    overview: { table: "memberships", select: "status,current_period_start,current_period_end,started_at,membership_plans(name,price,currency,reward_per_visit,max_reward)", title: "Deine Mitgliedschaft", owner: "user_id" },
    gyms: { table: "gyms", select: "name,city,address,postal_code,description", title: "Partner-Gyms" },
    activity: { table: "checkins", select: "checked_in_at,checked_out_at,status,duration_minutes,gyms(name,city),gym_locations(name,city)", title: "Deine Trainings", owner: "user_id" },
    rewards: { table: "rewards", select: "reward_date,amount,currency,status,created_at", title: "Dein Reward-Wallet", owner: "user_id", note: "Vorgemerkt = Training läuft noch oder wird geprüft. Freigegeben = gutgeschrieben." },
    profile: { table: "profiles", select: "full_name,email,locale,created_at", title: "Dein Profil", owner: "id" },
  },
  gym: {
    overview: { table: "gyms", select: "name,city,status", title: "Deine Standorte" },
    profile: { table: "gyms", select: "name,city,address,postal_code,description,status,created_at", title: "Gym-Profil" },
    checkins: { table: "checkins", select: checkinCore, title: "Check-ins", limit: 500 },
    members: { table: "checkins", select: checkinCore, title: "Mitglieder", note: "Besuche an deinen Standorten. Kontaktdaten von Mitgliedern bleiben privat.", limit: 1000 },
    revenue: { table: "gym_payouts", select: payoutCore, title: "Umsatz" },
    payouts: { table: "gym_payouts", select: payoutCore, title: "Auszahlungen", note: "Auszahlungen werden erst nach Stripe-Connect-Einrichtung und Betreiberfreigabe ausgeführt." },
    settings: { table: "gym_staff", select: "role,created_at,user_id,gyms(name),profiles(full_name,email)", title: "Team & Zugänge" },
  },
  admin: {
    overview: { table: "partner_applications", select: "gym_name,contact_name,email,phone,city,gym_type,message,status,created_at", title: "Partnerbewerbungen" },
    applications: { table: "partner_applications", select: "gym_name,contact_name,email,phone,city,gym_type,message,status,created_at,company_name,address,postal_code", title: "Partnerbewerbungen" },
    gyms: { table: "gyms", select: "name,city,address,postal_code,status,created_at,description,profiles(full_name,email)", title: "Partner-Gyms" },
    members: { table: "profiles", select: "full_name,email,role,locale,created_at,memberships(status,membership_plans(name))", title: "Konten", limit: 500 },
    memberships: { table: "membership_plans", select: "name,description,price,currency,reward_per_visit,max_reward,minimum_session_minutes,max_daily_reward,active,stripe_price_id,updated_at", title: "Tarife" },
    rewards: { table: "rewards", select: "reward_date,amount,currency,status,created_at,profiles(full_name,email)", title: "Rewards", limit: 500 },
    payments: { table: "stripe_events", select: "event_id,type,status,processed_at,created_at", title: "Zahlungsereignisse" },
    payouts: { table: "gym_payouts", select: payoutCore, title: "Gym-Auszahlungen" },
    fraud: { table: "fraud_events", select: "type,severity,status,created_at,metadata,profiles(full_name,email)", title: "Prüffälle" },
    analytics: { table: "checkins", select: "checked_in_at,checked_out_at,status,duration_minutes,gyms(name,city)", title: "Analytics", limit: 2000 },
    settings: { table: "audit_logs", select: "action,entity_type,entity_id,created_at,profiles(full_name)", title: "Systemprotokoll", note: "Alle sicherheitsrelevanten Vorgänge der Plattform.", limit: 300 },
  },
};
