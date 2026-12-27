// Where well-known theories, formulas and scales come from. Drafts name them all the time, and our paper search rarely
// finds the original, so these references are kept here. Each article was checked against its DOI on Crossref.

const article = (authors, year, title, venue, volume, issue, pages, doi) => ({ type: 'article', authors, year, title, venue, ...(volume && { volume }), ...(issue && { issue }), pages, doi });
const book = (authors, year, title, publisher) => ({ type: 'book', authors, year, title, publisher });

const FOUNDERS = [
  ['Technology Acceptance Model', /technology acceptance model/i, article(['Fred D. Davis'], 1989, 'Perceived Usefulness, Perceived Ease of Use, and User Acceptance of Information Technology', 'MIS Quarterly', '13', '3', '319-340', '10.2307/249008')],
  ['UTAUT', /unified theory of acceptance and use of technology|\bUTAUT\b/i, article(['Viswanath Venkatesh', 'Michael G. Morris', 'Gordon B. Davis', 'Fred D. Davis'], 2003, 'User Acceptance of Information Technology: Toward a Unified View', 'MIS Quarterly', '27', '3', '425-478', '10.2307/30036540')],
  ['Theory of Planned Behaviour', /theory of planned behaviou?r/i, article(['Icek Ajzen'], 1991, 'The theory of planned behavior', 'Organizational Behavior and Human Decision Processes', '50', '2', '179-211', '10.1016/0749-5978(91)90020-T')],
  ['Health Belief Model', /health belief model/i, article(['Irwin M. Rosenstock'], 1974, 'Historical Origins of the Health Belief Model', 'Health Education Monographs', '2', '4', '328-335', '10.1177/109019817400200403')],
  ['Protection Motivation Theory', /protection motivation theory/i, article(['Ronald W. Rogers'], 1975, 'A Protection Motivation Theory of Fear Appeals and Attitude Change', 'The Journal of Psychology', '91', '1', '93-114', '10.1080/00223980.1975.9915803')],
  ['Social Cognitive Theory', /social cognitive theory/i, article(['Albert Bandura'], 2001, 'Social Cognitive Theory: An Agentic Perspective', 'Annual Review of Psychology', '52', '1', '1-26', '10.1146/annurev.psych.52.1.1')],
  ['self-efficacy theory', /self[- ]efficacy theory/i, article(['Albert Bandura'], 1977, 'Self-efficacy: Toward a unifying theory of behavioral change', 'Psychological Review', '84', '2', '191-215', '10.1037/0033-295X.84.2.191')],
  ['Social Learning Theory', /social learning theory/i, book(['Albert Bandura'], 1977, 'Social Learning Theory', 'Prentice Hall')],
  ['Self-Determination Theory', /self[- ]determination theory/i, article(['Richard M. Ryan', 'Edward L. Deci'], 2000, 'Self-determination theory and the facilitation of intrinsic motivation, social development, and well-being', 'American Psychologist', '55', '1', '68-78', '10.1037/0003-066X.55.1.68')],
  ['Maslow’s hierarchy of needs', /(?:maslow['’]s\s+)?hierarchy of needs(?:\s+theory)?/i, article(['A. H. Maslow'], 1943, 'A theory of human motivation', 'Psychological Review', '50', '4', '370-396', '10.1037/h0054346')],
  ['Expectancy Theory', /expectancy theory/i, book(['Victor H. Vroom'], 1964, 'Work and Motivation', 'Wiley')],
  ['Equity Theory', /\bequity theory/i, article(['J. Stacy Adams'], 1965, 'Inequity in Social Exchange', 'Advances in Experimental Social Psychology', '2', null, '267-299', '10.1016/S0065-2601(08)60108-2')],
  ['Social Exchange Theory', /social exchange theory/i, article(['George C. Homans'], 1958, 'Social Behavior as Exchange', 'American Journal of Sociology', '63', '6', '597-606', '10.1086/222355')],
  ['Agency Theory', /\bagency theory/i, article(['Michael C. Jensen', 'William H. Meckling'], 1976, 'Theory of the firm: Managerial behavior, agency costs and ownership structure', 'Journal of Financial Economics', '3', '4', '305-360', '10.1016/0304-405X(76)90026-X')],
  ['Stakeholder Theory', /stakeholder theory/i, book(['R. Edward Freeman'], 1984, 'Strategic Management: A Stakeholder Approach', 'Pitman')],
  ['Resource-Based View', /resource[- ]based (?:view|theory)/i, article(['Jay Barney'], 1991, 'Firm Resources and Sustained Competitive Advantage', 'Journal of Management', '17', '1', '99-120', '10.1177/014920639101700108')],
  ['Signalling Theory', /signall?ing theory/i, article(['Michael Spence'], 1973, 'Job Market Signaling', 'The Quarterly Journal of Economics', '87', '3', '355-374', '10.2307/1882010')],
  ['Pecking Order Theory', /pecking order theory/i, article(['Stewart C. Myers', 'Nicholas S. Majluf'], 1984, 'Corporate financing and investment decisions when firms have information that investors do not have', 'Journal of Financial Economics', '13', '2', '187-221', '10.1016/0304-405X(84)90023-0')],
  ['Uses and Gratifications Theory', /uses and gratifications?(?:\s+theory)?/i, article(['Elihu Katz', 'Jay G. Blumler', 'Michael Gurevitch'], 1973, 'Uses and Gratifications Research', 'Public Opinion Quarterly', '37', '4', '509-523', '10.1086/268109')],
  ['Agenda-Setting Theory', /agenda[- ]setting theory/i, article(['Maxwell E. McCombs', 'Donald L. Shaw'], 1972, 'The Agenda-Setting Function of Mass Media', 'Public Opinion Quarterly', '36', '2', '176-187', '10.1086/267990')],
  ['Elaboration Likelihood Model', /elaboration likelihood model/i, article(['Richard E. Petty', 'John T. Cacioppo'], 1986, 'The Elaboration Likelihood Model of Persuasion', 'Advances in Experimental Social Psychology', '19', null, '123-205', '10.1016/S0065-2601(08)60214-2')],
  ['Diffusion of Innovations', /diffusion of innovations?(?:\s+theory)?/i, book(['Everett M. Rogers'], 2003, 'Diffusion of Innovations', 'Free Press')],
  ['DeLone and McLean model', /(?:delone and mclean['’]?s?|information systems? success)(?:\s+(?:is|information systems?))?(?:\s+success)?\s+model/i, article(['William H. DeLone', 'Ephraim R. McLean'], 1992, 'Information Systems Success: The Quest for the Dependent Variable', 'Information Systems Research', '3', '1', '60-95', '10.1287/isre.3.1.60')],
  ['Task-Technology Fit', /task[- ]technology fit(?:\s+(?:theory|model))?/i, article(['Dale L. Goodhue', 'Ronald L. Thompson'], 1995, 'Task-Technology Fit and Individual Performance', 'MIS Quarterly', '19', '2', '213-236', '10.2307/249689')],
  ['service quality model', /\bSERVQUAL\b(?:\s+model)?/, article(['A. Parasuraman', 'Valarie A. Zeithaml', 'Leonard L. Berry'], 1985, 'A Conceptual Model of Service Quality and Its Implications for Future Research', 'Journal of Marketing', '49', '4', '41-50', '10.1177/002224298504900403')],
  ['System Usability Scale', /system usability scale/i, article(['John Brooke'], 1996, 'SUS: A ‘Quick and Dirty’ Usability Scale', 'Usability Evaluation in Industry', null, null, '207-212', '10.1201/9781498710411-35')],
  ['Yamane formula', /(?:taro\s+)?yamane(?:['’]s?)?(?:\s+(?:sample size\s+)?formula)?/i, book(['Taro Yamane'], 1967, 'Statistics: An Introductory Analysis', 'Harper and Row'), 'Yamane'],
  ['Cochran formula', /cochran['’]?s?\s+(?:sample size\s+)?formula/i, book(['William G. Cochran'], 1977, 'Sampling Techniques', 'Wiley'), 'Cochran'],
  ['Krejcie and Morgan table', /krejcie\s+(?:and|&)\s+morgan(?:['’]s?)?(?:\s+(?:sample size\s+)?(?:table|formula))?/i, article(['Robert V. Krejcie', 'Daryle W. Morgan'], 1970, 'Determining Sample Size for Research Activities', 'Educational and Psychological Measurement', '30', '3', '607-610', '10.1177/001316447003000308'), 'Morgan'],
  ['Cronbach’s alpha', /cronbach['’]?s?\s+(?:coefficient\s+)?alpha/i, article(['Lee J. Cronbach'], 1951, 'Coefficient Alpha and the Internal Structure of Tests', 'Psychometrika', '16', '3', '297-334', '10.1007/BF02310555')],
].map(([name, says, paper, person]) => ({ name, says, paper, surname: person ?? paper.authors[0].split(' ').pop() }));

const GAP = /\s*\[add a source[^\]]*\]/gi;

/**
 * Takes out what the model wrote from memory about these ("Yamane (1967)", "(Davis, 1989)", "[add a source: Davis TAM]"),
 * so the clean-up doesn't turn it into a search. The real reference goes in with citeFounders.
 */
export function clearFounders(text) {
  return FOUNDERS.reduce((out, { says, surname }) => {
    if (!says.test(out)) return out;
    return out
      .replace(new RegExp(`\\s*\\((?:[A-Z][^()]*,\\s*)?${surname}[^()]{0,60}?,?\\s*(?:19|20)\\d{2}\\)`, 'g'), '')
      .replace(new RegExp(`(${surname}(?:['’]s?)?)\\s*\\((?:19|20)\\d{2}\\)`, 'g'), '$1')
      .replace(GAP, gap => (says.test(gap) || new RegExp(`\\b${surname}\\b`, 'i').test(gap) ? '' : gap));
  }, String(text ?? ''));
}

/** The works themselves. A student who cites one by hand has cited a real thing. */
export const FOUNDER_WORKS = FOUNDERS.map(f => f.paper);

/**
 * Cites the original behind each theory, formula or scale, straight after its name the first time it comes up.
 * @param {string} chapter - the rest of the chapter. What is named there already isn't cited again.
 * @returns {{ blocks: Array, sources: Array, names: string[] }} names = what was cited, for the student
 */
export function citeFounders(blocks, sources, chapter = '') {
  const added = [];
  const names = [];
  let out = blocks;
  for (const { name, says, paper } of FOUNDERS) {
    if (says.test(chapter) || sources.some(s => s.doi?.toLowerCase() === paper.doi?.toLowerCase() && paper.doi || s.title === paper.title)) continue;
    const at = out.findIndex(b => b.type === 'paragraph' && says.test(b.text));
    if (at === -1) continue;
    added.push(paper);
    names.push(name);
    const n = sources.length + added.length;
    out = out.map((b, i) => (i !== at ? b : { ...b, text: b.text.replace(new RegExp(`${says.source}(?:\\s*\\([A-Z&]{2,8}\\))?`, says.flags), found => `${found} [P${n}]`) }));
  }
  return { blocks: out, sources: [...sources, ...added], names };
}
