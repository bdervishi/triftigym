// Opt-in only: an unset or misspelled variable must never switch the login to the disabled demo flow.
export const isDemoMode = process.env.NEXT_PUBLIC_DEMO_MODE === "true";
