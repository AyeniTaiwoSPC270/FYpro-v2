import { usePaidFeatures } from '../../hooks/usePaidFeatures'
import { planName } from '../../data/planUsage'
import DashTopBar from '../dashboard/DashTopBar'

export default function AccountLayout({ title, intro, children }) {
  const { features } = usePaidFeatures()
  return (
    <div className="hm-page">
      <DashTopBar plan={planName(features)} />
      <main className="ac-main">
        <h1 className="fy-h1">{title}</h1>
        {intro && <p className="ac-intro">{intro}</p>}
        {children}
      </main>
    </div>
  )
}
