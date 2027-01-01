// Which guide fits a student's department. Kept apart from the guides' text so
// that linking to a guide doesn't download it.
const COMPUTING = /comput|software|cyber|data science|information (technology|systems?|science)/i
// Tried in this order, so that "Health Education" is education and "Agricultural Economics" is economics.
const FITS = [
  ['computing', COMPUTING],
  ['education', /educat|teach|counsel|human kinetics/i],
  ['science-and-engineering', /engineer/i],
  ['health-sciences', /nurs|medic|public health|health (sciences?|information)|pharmac|physiother|physiology|anatomy|radiograph|optometr|dentist|dietetic|nutrition/i],
  ['social-and-management-sciences', /econom/i],
  ['agriculture', /agric|agronom|animal (science|production|husbandry)|\bcrop|\bsoil|fisher|\bforest|veterinary|horticult/i],
  ['social-and-management-sciences', /social|management|business|account|econom|banking|finance|marketing|communication|sociolog|psycholog|politic|public admin|insurance|industrial relations/i],
  ['arts-and-humanities', /\barts?\b|english|literature|history|philosophy|religio|linguistic|theatre|music|french|russian|arabic|yoruba|igbo|hausa|classics|european studies|languages/i],
  ['science-and-engineering', /physical science|life science|^faculty of (pure |natural |applied )?sciences?\b|technology|animal|chemi|physic|biolog|geolog|botany|zoolog|statistic|mathematic/i],
]

/** @returns {string|null} the slug of the faculty guide */
export function guideFor({ faculty = '', department = '' } = {}) {
  // The department decides first: Computer Science sits in different faculties.
  for (const text of [department ?? '', faculty ?? '']) {
    const found = FITS.find(([, words]) => words.test(text))
    if (found) return found[0]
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
