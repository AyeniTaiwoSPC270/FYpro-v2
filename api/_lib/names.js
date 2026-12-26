// How authors' names are written. Shared with the browser, so keep it light.

const INITIALS = /^(?:\p{Lu}\.?|(?:\p{Lu}\.-?)+\p{Lu}?\.?)$/u;

/**
 * Some databases put the initials last ("Raheem S.B"), which makes "S.B" look like the surname.
 * Those come back as "Raheem, S.B". Any other name stays as it is.
 */
export function initialsLast(name) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (clean.includes(',')) return clean;
  const parts = clean.split(' ');
  let end = parts.length;
  while (end > 0 && INITIALS.test(parts[end - 1])) end--;
  if (end === parts.length || end === 0 || !/\p{L}{2}/u.test(parts[end - 1])) return clean;
  const [surname, before, initials] = [parts[end - 1].replace(/\.$/, ''), parts.slice(0, end - 1), parts.slice(end)];
  return `${surname}, ${[...before, ...initials].join(' ')}`;
}
