const COMMON = ["gmail.com", "hotmail.com", "hotmail.ch", "outlook.com", "bluewin.ch", "gmx.ch", "gmx.net", "icloud.com", "yahoo.com", "sunrise.ch", "hispeed.ch", "protonmail.com", "protonmail.ch", "googlemail.com"];
/** Real providers that only look like a typing mistake. */
const REAL = ["mail.com", "email.com", "ymail.com", "gmx.com", "gmx.de", "gmx.at", "gmx.li", "hotmail.de", "hotmail.fr", "hotmail.it", "hotmail.co.uk", "outlook.ch", "outlook.de", "outlook.fr", "yahoo.ch", "yahoo.de", "yahoo.fr", "yahoo.it"];

/** One letter wrong, missing, too many, or two swapped. */
function oneSlip(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const rest = (x: string, y: string, skipX: number, skipY: number) => x.slice(i + skipX) === y.slice(i + skipY);
  return rest(a, b, 1, 1) || rest(a, b, 1, 0) || rest(a, b, 0, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, b, 2, 2));
}

/** "kim@gmial.com" → "kim@gmail.com". Only a question to the person; null when nothing looks wrong. */
export function mailSuggestion(email: string) {
  const [, name, domain] = /^([^\s@]+)@([^\s@]+\.[^\s@]+)$/.exec(email.trim().toLowerCase()) ?? [];
  if (!domain || COMMON.includes(domain) || REAL.includes(domain)) return null;
  const match = /^gmail\.[a-z.]+$/.test(domain) ? "gmail.com" : COMMON.find(item => oneSlip(domain, item));
  return match ? `${name}@${match}` : null;
}
