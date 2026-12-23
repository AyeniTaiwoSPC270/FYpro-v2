import { useEffect, useRef } from 'react'
import { chartElement, tableElement } from '../write/drawFigure.js'
import { bodyLayout, coverSize, pointSize, shownPoints, SLIDE, titleSize } from './deck.js'

// Everything is placed in slide points, then scaled to however wide the slide is shown.
const pt = n => `calc(${n} * var(--pt))`

function Chart({ figure, width }) {
  const box = useRef(null)
  useEffect(() => { box.current.replaceChildren(figure.show === 'table' ? tableElement(figure) : chartElement(figure, { width: Math.max(420, width) })) }, [figure, width])
  return <div className="sl-slide__figure" ref={box} />
}

export default function SlideView({ slide, number }) {
  const points = shownPoints(slide)
  if (slide.cover) {
    return (
      <div className="sl-slide sl-slide--cover"><div>
        <p className="sl-slide__cover" style={{ fontSize: pt(coverSize(slide.title)) }}>{slide.title || 'Title'}</p>
        {points.map((p, i) => <p key={i} style={{ fontSize: pt(20) }}>{p}</p>)}
      </div></div>
    )
  }
  const { points: text, figure } = bodyLayout(slide)
  return (
    <div className="sl-slide"><div>
      <p className="sl-slide__title" style={{ left: pt(SLIDE.margin), top: pt(SLIDE.titleTop), width: pt(SLIDE.width - 2 * SLIDE.margin), height: pt(SLIDE.titleHeight), fontSize: pt(titleSize(slide.title)) }}>{slide.title || 'Title'}</p>
      {text && points.length > 0 && <ul style={{ left: pt(text.left), top: pt(SLIDE.bodyTop), width: pt(text.width), fontSize: pt(pointSize(points, text.width)) }}>{points.map((p, i) => <li key={i}>{p}</li>)}</ul>}
      {figure && <div className="sl-slide__place" style={{ left: pt(figure.left), top: pt(SLIDE.bodyTop), width: pt(figure.width), height: pt(SLIDE.bodyHeight), fontSize: pt(16) }}><Chart figure={slide.figure} width={figure.width} /></div>}
      <span className="sl-slide__number" style={{ fontSize: pt(14) }}>{number}</span>
    </div></div>
  )
}
