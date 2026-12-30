// Works out the sums behind an AI's comment, so a student is never told that a correct figure is wrong.
// The AI writes the working and this file does the arithmetic. No eval: only numbers, brackets and + - * / ^ are read.

const SIGNS = { '×': '*', '·': '*', '÷': '/', '−': '-', '–': '-', '²': '^2', '³': '^3' };
const tidy = text => String(text ?? '').replace(/[×·÷−–²³]/g, ch => SIGNS[ch]).replace(/(\d)\s*x\s*(?=[\d(])/gi, '$1*').replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/%/g, '');

/** @returns {number|null} null when it is not a sum, or has anything in it but figures and signs */
export function workOut(expression) {
  const text = tidy(expression).split('=')[0];
  const parts = text.match(/\d+(?:\.\d+)?|\.\d+|[-+*/^()]/g) ?? [];
  if (parts.length > 200 || parts.join('') !== text.replace(/\s+/g, '') || !/[\d.)]\s*[-+*/^]\s*[\d.(-]/.test(text)) return null;
  let i = 0;
  const single = () => {
    const part = parts[i++];
    if (part === '-') return -single();
    if (part === '(') { const inside = add(); return parts[i++] === ')' ? inside : NaN; }
    return /^[\d.]/.test(part ?? '') ? Number(part) : NaN;
  };
  const power = () => { const base = single(); return parts[i] === '^' ? (i++, base ** power()) : base; };
  const times = () => { let n = power(); while (parts[i] === '*' || parts[i] === '/') n = parts[i++] === '*' ? n * power() : n / power(); return n; };
  const add = () => { let n = times(); while (parts[i] === '+' || parts[i] === '-') n = parts[i++] === '+' ? n + times() : n - times(); return n; };
  const answer = add();
  return i === parts.length && Number.isFinite(answer) ? answer : null;
}

const NUMBER = /\d+(?:\.\d+)?/g;
const figures = text => tidy(text).match(NUMBER) ?? [];

/** Whether a written figure is this answer once it is rounded. A share may be written as a percentage. */
function agrees(answer, figure) {
  const written = Number(figure);
  const step = 10 ** -(String(figure).split('.')[1]?.length ?? 0);
  return [answer, answer * 100].some(n => Math.abs(n - written) <= step * 0.51 + 1e-9);
}

const neat = n => String(Number(n.toFixed(Math.abs(n) < 10 ? 3 : 2)));

// A sum written inside a sentence, and the first figure given after it: "384.16 / (1 + 383.16/3,200), which is about 321".
function sumInWords(detail) {
  for (const found of tidy(detail).matchAll(/[\d(][\d.\s()+*/^-]*[+*/^-][\d.\s()+*/^-]*[\d)]/g)) {
    const answer = workOut(found[0]);
    const said = tidy(detail).slice(found.index + found[0].length).split(/[.;]\s/)[0].match(/\d+(?:\.\d+)?/)?.[0];
    if (answer !== null && said) return { answer, said };
  }
  return null;
}

/** True when a comment's own arithmetic is wrong and the figure it complains about is right. For a comment with no working. */
export function disproved({ detail, quote }) {
  const sum = sumInWords(detail);
  return Boolean(sum && !agrees(sum.answer, sum.said) && figures(quote).some(f => agrees(sum.answer, f)));
}

/**
 * Checks the points that say a figure is wrong, and takes "working" and "stated" off the rest.
 * - The draft's figure is right: the point is dropped.
 * - It is wrong, and the comment gives another wrong figure: the comment says what the sum really comes to.
 * - There is no working to check: the student is asked to work it out before changing anything.
 * @param {object[]} points - each may have "working" (the sum, in figures) and "stated" (the figure in the draft)
 * @param {'detail'|'body'} says - the field that holds the comment
 */
export function checkSums(points, says = 'detail') {
  return (Array.isArray(points) ? points : []).flatMap(point => {
    if (!point || typeof point !== 'object') return [];
    const { working, stated, ...rest } = point;
    const detail = String(rest[says] ?? '');
    const answer = workOut(working);
    const figure = figures(stated)[0];
    if (answer !== null && figure) {
      if (agrees(answer, figure)) return [];
      if (figures(detail).some(f => agrees(answer, f))) return [rest];
      return [{ ...rest, [says]: `${String(working).split('=')[0].trim()} comes to ${neat(answer)}, but the draft says ${String(stated).trim().slice(0, 40)}.`, fix: 'Check the sum and correct the figure everywhere it appears.' }];
    }
    if (disproved({ detail, quote: rest.quote })) return [];
    if (rest.rule !== 'sum' || sumInWords(detail)) return [rest];
    return [{ ...rest, fix: [String(rest.fix ?? '').trim(), 'Work it out yourself before you change it.'].filter(Boolean).join(' ') }];
  });
}
