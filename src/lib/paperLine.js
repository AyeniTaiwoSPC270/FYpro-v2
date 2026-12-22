export function paperLine(paper) {
  return [paper.authors?.[0], paper.year, paper.citationCount > 0 && `cited ${paper.citationCount} times`].filter(Boolean).join(', ')
}
