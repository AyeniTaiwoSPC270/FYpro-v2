import { useEffect, useRef, useState } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { citationAt, extensions, setCiteLabel, setCitePick, showComments } from './extensions.js'
import { EMPTY_DOC } from './doc.js'

const TYPING_PAUSE = 300

// One chapter's text. Mounted again (with a new key) when the chapter changes, or when
// its text is replaced from outside, so undo never crosses from one chapter into another.
export default function ChapterEditor({ section, content, label, comments, activeComment, onPickComment, onPickCite, onChange, onReady }) {
  const timer = useRef(null)
  const latest = useRef(onChange)
  useEffect(() => { latest.current = onChange })
  const [parts] = useState(() => extensions(section.number))

  const editor = useEditor({
    extensions: parts,
    content: content ?? EMPTY_DOC,
    onBeforeCreate: ({ editor: e }) => { e.storage.cite.label = label },
    editorProps: { attributes: { class: 'wr-text', 'aria-label': `${section.title}, chapter text`, role: 'textbox', 'aria-multiline': 'true', lang: 'en-GB', spellcheck: 'true' } },
    onUpdate: ({ editor: e }) => {
      clearTimeout(timer.current)
      timer.current = setTimeout(() => { timer.current = null; latest.current(e.getJSON()) }, TYPING_PAUSE)
    },
  })

  // Anything typed in the last moment is handed over before the page or chapter goes away.
  useEffect(() => {
    if (!editor) return
    const handOver = () => {
      if (timer.current === null) return
      clearTimeout(timer.current)
      timer.current = null
      latest.current(editor.getJSON())
    }
    onReady(editor, handOver)
    const hide = () => { if (document.visibilityState === 'hidden') handOver() }
    document.addEventListener('visibilitychange', hide, true)
    window.addEventListener('pagehide', handOver, true)
    return () => {
      document.removeEventListener('visibilitychange', hide, true)
      window.removeEventListener('pagehide', handOver, true)
      handOver()
      onReady(null)
    }
  }, [editor]) // eslint-disable-line react-hooks/exhaustive-deps -- onReady is a state setter

  useEffect(() => { if (editor) setCiteLabel(editor, label) }, [editor, label])
  useEffect(() => { if (editor) showComments(editor, comments, activeComment) }, [editor, comments, activeComment])

  useEffect(() => { if (editor) setCitePick(editor, pos => onPickCite(citationAt(editor.state.doc, pos, label))) })

  function pick(e) {
    const id = e.target.closest('[data-comment]')?.dataset.comment
    if (id) onPickComment(id)
  }
  return <EditorContent editor={editor} onClick={pick} />
}
