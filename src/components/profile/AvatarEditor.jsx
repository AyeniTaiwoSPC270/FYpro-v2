import { useCallback, useEffect, useRef, useState } from 'react'
import Cropper from 'react-easy-crop'
import { getCroppedBlob } from '../../lib/avatar'
import { showToast } from '../Toast'
import Dialog from '../Dialog'

// The photo, a button to pick a new one, and a box to crop it. `onSave` uploads the result.
export default function AvatarEditor({ avatarUrl, initials, onSave }) {
  const [picked, setPicked] = useState(null)   // object URL of the file being cropped
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [area, setArea] = useState(null)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef(null)
  const close = useCallback(() => { if (!saving) setPicked(null) }, [saving])

  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked) }, [picked])

  function pick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''   // so the same file can be picked again
    if (!file) return
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setPicked(URL.createObjectURL(file))
  }

  async function save() {
    setSaving(true)
    try {
      await onSave(await getCroppedBlob(picked, area, 512))
      setPicked(null)
    } catch (err) {
      console.error('[AvatarEditor] crop failed:', err)
      showToast('That picture could not be used. Try another one.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="av">
      <span className="av-face">{avatarUrl ? <img src={avatarUrl} alt="Your photo" /> : initials}</span>
      <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => inputRef.current?.click()}>{avatarUrl ? 'Change photo' : 'Add a photo'}</button>
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={pick} />
      {picked && (
        <Dialog title="Crop your photo" onClose={close}>
          <div className="av-crop">
            <Cropper
              image={picked} crop={crop} zoom={zoom} aspect={1} cropShape="round" showGrid={false}
              onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_, pixels) => setArea(pixels)}
            />
          </div>
          <label className="av-zoom">Zoom<input type="range" min={1} max={3} step={0.01} value={zoom} onChange={e => setZoom(Number(e.target.value))} /></label>
          <div className="fy-dialog__row">
            <button type="button" className="fy-btn fy-btn--line" onClick={close} disabled={saving}>Cancel</button>
            <button type="button" className="fy-btn fy-btn--blue" onClick={save} disabled={saving || !area}>{saving ? 'Saving…' : 'Save photo'}</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
