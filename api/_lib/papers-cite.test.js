import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('./cache.js', () => ({ getCached: vi.fn(async () => null), setCached: vi.fn() }));
const { searchQueries, dedupe, extractDoi, fetchPapersToCite } = await import('./papers.js');

describe('extractDoi', () => {
  it('finds a DOI however it is pasted', () => {
    expect(extractDoi('https://doi.org/10.1016/j.jbusres.2020.01.003')).toBe('10.1016/j.jbusres.2020.01.003');
    expect(extractDoi('doi: 10.1000/abc(12)34.')).toBe('10.1000/abc(12)34');
    expect(extractDoi('(see 10.1000/abc)')).toBe('10.1000/abc');
    expect(extractDoi('https://x.org/a?doi=10.1000%2Fabc&y=1')).toMatch(/^10\.1000\/abc/);
    expect(extractDoi('mobile money 2021')).toBeNull();
    expect(extractDoi('100% of traders')).toBeNull();
  });
});

it('dedupe keeps the first copy and fills its gaps from the second', () => {
  const out = dedupe([{ title: 'A paper', doi: '10.1/A', venue: 'X', abstract: null }, { title: 'A Paper', doi: '10.1/a', venue: 'Y', issue: '2', abstract: 'text' }, { title: 'Another' }]);
  expect(out).toEqual([{ title: 'A paper', doi: '10.1/A', venue: 'X', abstract: 'text', issue: '2' }, { title: 'Another' }]);
});

describe('fetchPapersToCite', () => {
  const json = body => ({ ok: true, status: 200, json: async () => body });
  beforeEach(() => { global.fetch = vi.fn(); });

  it('looks a DOI up in Crossref with everything a reference needs', async () => {
    fetch.mockResolvedValueOnce(json({ message: { type: 'journal-article', title: ['Savings <i>now</i>'], author: [{ given: 'Ada', family: 'Obi' }, { name: 'World Bank' }], published: { 'date-parts': [[2021, 3]] }, 'container-title': ['African Finance'], volume: '4', issue: '2', page: '1-9', publisher: 'X', DOI: '10.1000/a' } }));
    const [p] = await fetchPapersToCite('https://doi.org/10.1000/a');
    expect(p).toMatchObject({ title: 'Savings now', authors: ['Ada Obi', 'World Bank'], year: 2021, venue: 'African Finance', volume: '4', issue: '2', pages: '1-9', type: 'article' });
    expect(p.publisher).toBeUndefined();
    expect(fetch.mock.calls[0][0]).toBe('https://api.crossref.org/works/10.1000%2Fa');
  });
  it('tries OpenAlex when Crossref does not have it, and copes with neither', async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 404 }).mockResolvedValueOnce(json({ title: 'A thesis', type: 'dissertation', publication_year: 2020, authorships: [], doi: 'https://doi.org/10.1000/b' }));
    expect((await fetchPapersToCite('10.1000/b'))[0]).toMatchObject({ title: 'A thesis', type: 'thesis' });
    fetch.mockRejectedValue(new Error('down'));
    expect(await fetchPapersToCite('10.1000/c')).toEqual([]);
  });
});

describe('searchQueries', () => {
  it('leaves a short topic alone', () => {
    expect(searchQueries('mobile money and savings')).toEqual(['mobile money and savings']);
  });
  it('cuts a long title to its key words, from both ends', () => {
    const [first, last] = searchQueries('Finite element analysis of thermal stress in the inner wall of a steel flue-gas stack under progressive ash-fouling thickness using a parametric ANSYS Mechanical model for a 10 TPH industrial boiler');
    expect(first).toBe('finite element thermal stress wall steel');
    expect(last).toBe('flue-gas stack ash-fouling thickness industrial boiler');
  });
  it('drops the case study and the place', () => {
    expect(searchQueries('Design and implementation of a hostel allocation system using machine learning: a case study of the University of Lagos')).toEqual(['hostel allocation machine learning']);
  });
  it('never returns an empty search', () => {
    expect(searchQueries('a study of the effect of the design of the system in Lagos')[0]).toBeTruthy();
    expect(searchQueries(null)).toEqual(['']);
  });
});
