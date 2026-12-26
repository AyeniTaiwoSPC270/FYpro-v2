// How authors' names are written. Shared with the browser, so keep it light.

const INITIALS = /^(?:\p{Lu}\.?|(?:\p{Lu}\.-?)+\p{Lu}?\.?)$/u;

/**
 * Some databases put the initials last ("Raheem S.B"), which makes "S.B" look like the surname.
 * Whoever writes them last also writes the surname first ("Afolayan Taiye J."). Those come back as
 * "Raheem, S.B" and "Afolayan, Taiye J.". Any other name stays as it is.
 */
export function initialsLast(name) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (clean.includes(',')) return clean;
  const parts = clean.split(' ');
  let end = parts.length;
  while (end > 0 && INITIALS.test(parts[end - 1])) end--;
  if (end === parts.length || end === 0 || !/\p{L}{2}/u.test(parts[end - 1])) return clean;
  if (INITIALS.test(parts[0])) return clean;
  return `${parts[0].replace(/\.$/, '')}, ${parts.slice(1).join(' ')}`;
}
