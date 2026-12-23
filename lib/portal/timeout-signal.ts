/** Ends a request that hangs, e.g. on bad Wi-Fi, so that a display notices it. Old browsers simply wait longer. */
export const timeoutSignal = (ms: number) => typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;
