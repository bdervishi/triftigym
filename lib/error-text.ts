/** Text for the person after a failed request. Our own errors carry a German message; the browser's are English and technical. */
export function errorText(failure: unknown, fallback: string): string {
  const { name, message } = (failure ?? {}) as { name?: string; message?: string };
  // fetch reports a missing connection as TypeError ("Failed to fetch", "Load failed").
  if (name === "TypeError" || name === "TimeoutError" || name === "AuthRetryableFetchError") return "Keine Verbindung. Bitte Internet prüfen und erneut versuchen.";
  // The server answered with an error page instead of JSON.
  if (name === "SyntaxError" || !message) return fallback;
  return message;
}
