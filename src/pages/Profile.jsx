import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { useUser } from '../hooks/useUser'
import { useProjectState } from '../hooks/useProjectState'
import { supabase } from '../lib/supabase'
import { updateUserProfile } from '../lib/db'
import { withCacheBust } from '../lib/avatar'
import { showToast } from '../components/Toast'
import AvatarEditor from '../components/profile/AvatarEditor'
import SchoolFields from '../components/SchoolFields'
import AccountLayout from '../features/account/AccountLayout'

function ProfileForm({ user }) {
  const { state, set } = useApp()
  const [name, setName] = useState(user.user_metadata?.full_name || '')
  const [school, setSchool] = useState({
    university: state.university || '', faculty: state.faculty || '', department: state.department || '', level: state.level || '',
  })
  const [photo, setPhoto] = useState(user.user_metadata?.avatar_url || null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const initials = (name || user.email || '?').split(' ').map(w => w[0] ?? '').join('').slice(0, 2).toUpperCase()

  async function savePhoto(blob) {
    try {
      const path = `${user.id}.jpg`
      const { error: failed } = await supabase.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
      if (failed) throw failed
      // The path never changes, so the address needs a new ending for browsers to show the new photo.
      const url = withCacheBust(supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl)
      await Promise.all([supabase.auth.updateUser({ data: { avatar_url: url } }), updateUserProfile({ avatar_url: url })])
      setPhoto(url)
      showToast('Photo changed')
    } catch (err) {
      console.error('[profile] photo upload failed:', err)
      showToast('Your photo did not upload. Please try again.', 'error')
    }
  }

  async function save(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const fullName = name.trim()
      await updateUserProfile({ full_name: fullName, ...school })
      const { error: failed } = await supabase.auth.updateUser({ data: { full_name: fullName } })
      if (failed) throw failed
      set({ name: fullName, ...school })
      showToast('Saved')
    } catch (err) {
      console.error('[profile] save failed:', err)
      setError('Your changes did not save. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="ac-card ac-form" onSubmit={save}>
      <AvatarEditor avatarUrl={photo} initials={initials} onSave={savePhoto} />
      <div className="fy-field">
        <label htmlFor="profile-name">Full name</label>
        <input id="profile-name" className="fy-input" type="text" autoComplete="name" maxLength={120} required value={name} onChange={e => setName(e.target.value)} />
        <span className="fy-small fy-muted">This is the name on your certificates.</span>
      </div>
      <SchoolFields value={school} onChange={setSchool} />
      {error && <p className="fy-note fy-note--bad" role="alert">{error}</p>}
      <button type="submit" className="fy-btn fy-btn--blue" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save changes'}</button>
    </form>
  )
}

export default function Profile() {
  const { user } = useUser()
  const { isLoading } = useProjectState()
  return (
    <AccountLayout title="Profile" intro={user?.email}>
      {user && !isLoading ? <ProfileForm user={user} /> : <div className="skeleton-shimmer" style={{ height: 520, marginTop: 24, borderRadius: 24 }} aria-hidden="true" />}
    </AccountLayout>
  )
}
