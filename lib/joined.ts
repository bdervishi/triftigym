const KEY = "gymora-warteliste";
/** Remembers on this device only that somebody signed up, so the daily puzzle does not ask again every day. */
export const hasJoined = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
export const setJoined = (joined: boolean) => { try { if (joined) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch { /* not allowed */ } };
