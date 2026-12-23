// Which guide fits a student's department. Kept apart from the guides' text so
// that linking to a guide doesn't download it.
const COMPUTING = /comput|software|cyber|data science|information (technology|systems?|science)/i
const PEOPLE = /social|management|business|account|econom|banking|finance|marketing|communication|sociolog|psycholog|politic|public admin|educat|counsel|insurance|industrial relations/i
const LAB = /engineer|physical science|life science|^faculty of (pure |natural |applied )?sciences?\b|technology|agric|agronom|animal|crop|soil|chemi|physic|biolog|geolog|botany|zoolog|statistic|mathematic/i

/** @returns {'computing'|'social-and-management-sciences'|'science-and-engineering'|null} */
export function guideFor({ faculty = '', department = '' } = {}) {
  // The department decides first: Computer Science sits in different faculties.
  for (const text of [department ?? '', faculty ?? '']) {
    if (COMPUTING.test(text)) return 'computing'
    if (PEOPLE.test(text)) return 'social-and-management-sciences'
    if (LAB.test(text)) return 'science-and-engineering'
  }
  return null
}

/** The part of the guide for a chapter, from its title. */
export function guidePart(title = '') {
  if (/introduc/i.test(title)) return 'introduction'
  if (/literature|theor/i.test(title)) return 'literature'
  if (/method|design|material/i.test(title)) return 'methodology'
  if (/result|analysis|finding|implement|discussion/i.test(title)) return 'results'
  if (/conclu|summary|recommend/i.test(title)) return 'conclusion'
  return ''
}
