import { useEffect, useId } from 'react'

export default function Dialog({ title, children, onClose, wide = false }) {
  const id = useId()
  useEffect(() => {
    const close = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])
  return (
    <div className="fy-veil" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`fy-dialog${wide ? ' fy-dialog--wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <h2 id={id} className="fy-h3">{title}</h2>
        {children}
      </div>
    </div>
  )
}
