import { Link } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'

export default function NotFound() {
  return (
    <AuthLayout
      title="Page not found" intro="The address may be wrong, or the page has been removed."
      below={<Link to="/contact" className="fy-link">Tell us what is missing</Link>}
    >
      <Link to="/dashboard" className="fy-btn fy-btn--blue fy-btn--wide">Go to my projects</Link>
      <Link to="/" className="fy-btn fy-btn--line fy-btn--wide" style={{ marginTop: 10 }}>Home page</Link>
    </AuthLayout>
  )
}
