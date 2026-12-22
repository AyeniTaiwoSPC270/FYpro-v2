import { useEffect, useState } from 'react'
import AuthLayout from '../components/AuthLayout'

const WA_URL = 'https://wa.me/2348029061967?text=Hi%2C%20FYPro%20seems%20to%20be%20in%20maintenance%20and%20I%20need%20urgent%20help.'

const DEFAULT_MESSAGE =
  'We are working on the site. Your projects are safe, and we will be back soon.'

export default function MaintenancePage() {
  const [message, setMessage] = useState('')

  useEffect(() => {
    fetch('/api/admin?action=maintenance-info')
      .then(r => r.json())
      .then(d => { if (d.maintenance_message) setMessage(d.maintenance_message) })
      .catch(() => {})
  }, [])

  return (
    <AuthLayout title="FYPro is down for maintenance" intro={message || DEFAULT_MESSAGE}>
      <a href={WA_URL} target="_blank" rel="noopener noreferrer" className="fy-btn fy-btn--line fy-btn--wide">Urgent? Message us on WhatsApp</a>
    </AuthLayout>
  )
}
