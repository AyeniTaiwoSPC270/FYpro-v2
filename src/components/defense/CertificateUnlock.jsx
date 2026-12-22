import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { CERTIFICATE_SCORE } from '../../data/defence'
import CertificateDownloadModal from './CertificateDownloadModal'

export default function CertificateUnlock({ score, defenseSessionId, topic }) {
  const [isCertModalOpen, setIsCertModalOpen] = useState(false)
  const [shareLoading, setShareLoading] = useState(false)
  const [shareError,   setShareError]   = useState(null)

  async function handleShare() {
    if (!defenseSessionId) { setShareError('Your certificate is not ready yet. Reload the page and try again.'); return }
    setShareError(null)
    setShareLoading(true)
    try {
      // Fetch the certificate PDF (same endpoint as download, auth required)
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Not authenticated')

      const res = await fetch('/api/certificate', {
        method: 'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ defense_session_id: defenseSessionId }),
      })

      if (!res.ok) {
        let data = {}
        try { data = await res.json() } catch { /* ignore */ }
        throw new Error(data.error || data.message || 'Your certificate could not be made. Please try again.')
      }

      const blob = await res.blob()
      const pdfFile = new File([blob], 'FYPro-Certificate.pdf', { type: 'application/pdf' })
      const truncatedTopic = (topic || 'my research project').slice(0, 60)
      const shareText = `I scored ${score}/10 in a practice defence of my project, "${truncatedTopic}", on FYPro. Try yours: https://www.fypro.com.ng`

      // Try Web Share API with PDF file attached
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [pdfFile] })) {
        try {
          await navigator.share({
            files: [pdfFile],
            title: 'FYPro defence certificate',
            text:  shareText,
          })
          return
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return
          // Other errors fall through to text-only fallback
        }
      }

      // Fallback: WhatsApp text-only (no file — Web Share not supported or failed)
      const encoded = encodeURIComponent(shareText)
      window.open(`https://wa.me/?text=${encoded}`, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setShareError(err.message || 'That did not share. Please try again.')
    } finally {
      setShareLoading(false)
    }
  }

  // No finished session on the server means there is no score to certify.
  if (score < CERTIFICATE_SCORE || !defenseSessionId) return null

  return (
    <section className="st-card">
      <h2>You earned a certificate</h2>
      <p>It shows your score and topic, with a number anyone can check on FYPro. It is for practice and does not replace your department’s defence.</p>
      <div className="st-actions">
        <button type="button" className="fy-btn fy-btn--blue" onClick={() => setIsCertModalOpen(true)}>Download certificate</button>
        <button type="button" className="fy-btn fy-btn--line" onClick={handleShare} disabled={shareLoading}>{shareLoading ? 'Getting it ready…' : 'Share it'}</button>
      </div>
      {shareError && <p className="fy-note fy-note--bad" role="alert" style={{ marginTop: 16 }}>{shareError}</p>}
      <CertificateDownloadModal isOpen={isCertModalOpen} onClose={() => setIsCertModalOpen(false)} defenseSessionId={defenseSessionId} />
    </section>
  )
}
