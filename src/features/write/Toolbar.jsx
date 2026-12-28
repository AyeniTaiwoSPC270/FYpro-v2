import { useEffect, useRef, useState } from 'react'
import { useEditorState } from '@tiptap/react'

const icon = d => <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
const ICONS = {
  undo:    icon('M6 4L2.5 7.5 6 11M3 7.5h7.5a4 4 0 0 1 0 8H8'),
  redo:    icon('M12 4l3.5 3.5L12 11M15 7.5H7.5a4 4 0 0 0 0 8H10'),
  bullets: icon('M7 4.5h9M7 9h9M7 13.5h9M2.5 4.5h.01M2.5 9h.01M2.5 13.5h.01'),
  numbers: icon('M8 4.5h8M8 9h8M8 13.5h8M2.5 3L4 2.5v4.5M2.5 11.5h2.2l-2.2 3.5h2.4'),
  left:    icon('M2.5 4h13M2.5 7.5h8M2.5 11h13M2.5 14.5h8'),
  center:  icon('M2.5 4h13M5 7.5h8M2.5 11h13M5 14.5h8'),
  justify: icon('M2.5 4h13M2.5 7.5h13M2.5 11h13M2.5 14.5h13'),
  chart:   icon('M2.5 2.5v13h13M6 12.5V9M9.5 12.5V5M13 12.5V7.5'),
  table:   icon('M2.5 3.5h13v11h-13zM2.5 7.5h13M2.5 11h13M7 3.5v11'),
  picture: icon('M2.5 3.5h13v11h-13zM2.5 12l4-4 3 3 2-2 4 4M11.5 7h.01'),
  code:    icon('M6 5L2.5 9 6 13M12 5l3.5 4L12 13'),
}
const COLOURS = [['Black', null], ['Blue', '#1556FF'], ['Red', '#D0283A'], ['Green', '#0A7A4F']]

function Tool({ label, on, children, ...rest }) {
  // Keeps the cursor in the text, so the button acts on what is selected.
  return <button type="button" title={label} aria-label={label} aria-pressed={on} onMouseDown={e => e.preventDefault()} {...rest}>{children}</button>
}

function ColourMenu({ editor, current }) {
  const [open, setOpen] = useState(null) // where the menu goes, or null
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const away = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) setOpen(null) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', away)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', away) }
  }, [open])
  // Placed on the screen itself: on a phone the toolbar scrolls sideways and would cut the menu off.
  const toggle = () => {
    const box = ref.current.getBoundingClientRect()
    setOpen(o => (o ? null : { top: box.bottom + 6, left: Math.min(box.left, window.innerWidth - 150) }))
  }
  const pick = colour => {
    const chain = editor.chain().focus()
    ;(colour ? chain.setColor(colour) : chain.unsetColor()).run()
    setOpen(null)
  }
  return (
    <span className="wr-colour" ref={ref}>
      <Tool label="Text colour" aria-expanded={Boolean(open)} onClick={toggle}><span className="wr-colour__a" style={{ borderColor: current || 'var(--ink)' }}>A</span></Tool>
      {open && (
        <span className="wr-colour__menu" style={open}>
          {COLOURS.map(([name, value]) => <Tool key={name} label={name} on={(current ?? null) === value} onClick={() => pick(value)}><i style={{ background: value ?? 'var(--ink)' }} />{name}</Tool>)}
        </span>
      )}
    </span>
  )
}

export default function Toolbar({ editor, onPage, onChart, onPicture, onEquation, onCaption }) {
  const file = useRef(null)
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: e.isActive('heading') ? String(e.getAttributes('heading').level) : 'text',
      bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), highlight: e.isActive('highlight'),
      bullets: e.isActive('bulletList'), numbers: e.isActive('orderedList'), quote: e.isActive('blockquote'),
      align: ['left', 'center', 'justify'].find(a => e.isActive({ textAlign: a })) ?? 'justify',
      table: e.isActive('table'), code: e.isActive('codeBlock'), colour: e.getAttributes('textStyle').color ?? null,
      cite: e.isActive('cite') ? { named: e.getAttributes('cite').named } : null,
      canUndo: e.can().undo(), canRedo: e.can().redo(),
    }),
  })
  const run = command => () => command(editor.chain().focus()).run()
  return (
    <div className="wr-tools" role="toolbar" aria-label="Formatting">
      <div>
        <Tool label="Undo" disabled={!s.canUndo} onClick={run(c => c.undo())}>{ICONS.undo}</Tool>
        <Tool label="Redo" disabled={!s.canRedo} onClick={run(c => c.redo())}>{ICONS.redo}</Tool>
      </div>
      <div>
        <select
          aria-label="Text style" value={s.style}
          onChange={e => (e.target.value === 'text' ? editor.chain().focus().setParagraph().run() : editor.chain().focus().setHeading({ level: Number(e.target.value) }).run())}
        >
          <option value="text">Normal text</option>
          <option value="2">Heading</option>
          <option value="3">Subheading</option>
          <option value="4">Small heading</option>
        </select>
      </div>
      <div>
        <Tool label="Bold" on={s.bold} onClick={run(c => c.toggleBold())}><b>B</b></Tool>
        <Tool label="Italic" on={s.italic} onClick={run(c => c.toggleItalic())}><i>I</i></Tool>
        <Tool label="Underline" on={s.underline} onClick={run(c => c.toggleUnderline())}><u>U</u></Tool>
        <Tool label="Highlight" on={s.highlight} onClick={run(c => c.toggleHighlight())}><mark>H</mark></Tool>
        <ColourMenu editor={editor} current={s.colour} />
      </div>
      <div>
        <Tool label="Bulleted list" on={s.bullets} onClick={run(c => c.toggleBulletList())}>{ICONS.bullets}</Tool>
        <Tool label="Numbered list" on={s.numbers} onClick={run(c => c.toggleOrderedList())}>{ICONS.numbers}</Tool>
      </div>
      <div>
        {['left', 'center', 'justify'].map(a => <Tool key={a} label={{ left: 'Align left', center: 'Centre', justify: 'Justify' }[a]} on={s.align === a} onClick={run(c => c.setTextAlign(a))}>{ICONS[a]}</Tool>)}
      </div>
      <div>
        <Tool label="Add a table" disabled={s.table} onClick={run(c => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))}>{ICONS.table}</Tool>
        <Tool label="Add a chart from your data" onClick={onChart}>{ICONS.chart}Chart</Tool>
        <Tool label="Add a photo or screenshot" onClick={() => file.current.click()}>{ICONS.picture}Picture</Tool>
        <input ref={file} type="file" accept="image/*" hidden onChange={e => { const [chosen] = e.target.files; e.target.value = ''; if (chosen) onPicture(chosen) }} />
        <Tool label="Code" on={s.code} onClick={run(c => c.toggleCodeBlock())}>{ICONS.code}Code</Tool>
        <Tool label="Add an equation" onClick={onEquation}>Σ Equation</Tool>
        {s.table && (
          <>
            <Tool label="Give the table a caption and number" onClick={onCaption}>Caption</Tool>
            <Tool label="Add a row" onClick={run(c => c.addRowAfter())}>+ Row</Tool>
            <Tool label="Add a column" onClick={run(c => c.addColumnAfter())}>+ Column</Tool>
            <Tool label="Delete this row" onClick={run(c => c.deleteRow())}>- Row</Tool>
            <Tool label="Delete this column" onClick={run(c => c.deleteColumn())}>- Column</Tool>
            <Tool label="Delete the table" onClick={run(c => c.deleteTable())}>Delete table</Tool>
          </>
        )}
      </div>
      {s.cite && (
        <div className="wr-tools__cite">
          <Tool label="In brackets, for the end of a sentence" on={!s.cite.named} onClick={run(c => c.updateAttributes('cite', { named: false }))}>(Name, year)</Tool>
          <Tool label="As part of the sentence" on={s.cite.named} onClick={run(c => c.updateAttributes('cite', { named: true }))}>Name (year)</Tool>
          <Tool label="Remove this citation" onClick={run(c => c.deleteSelection())}>Remove</Tool>
        </div>
      )}
      <div><button type="button" onClick={onPage}>Page</button></div>
    </div>
  )
}
