// What shows for the moment before a page's code arrives. Same shape and
// classes as the real page, so nothing jumps when it lands.
const Bar = ({ w = '100%', h, r = 24, style }) => <div className="skeleton-shimmer" style={{ width: w, height: h, borderRadius: r, ...style }} />

const TopBar = () => (
  <div className="hm-bar"><div className="fy-wrap hm-bar__row"><Bar w={110} h={28} r={8} /></div></div>
)

export function AuthPageSkeleton() {
  return (
    <div className="fy-page fy-auth" aria-hidden="true">
      <Bar w={110} h={30} r={8} style={{ marginBottom: 26 }} />
      <div className="fy-card fy-auth__sheet"><Bar h={300} r={14} /></div>
    </div>
  )
}

export function PublicPageSkeleton() {
  return (
    <div className="fy-page" aria-hidden="true">
      <TopBar />
      <div className="fy-wrap" style={{ paddingTop: 72, display: 'grid', gap: 20 }}>
        <Bar w="min(100%, 560px)" h={56} r={14} />
        <Bar h={420} />
      </div>
    </div>
  )
}

export function DashboardPageSkeleton() {
  return (
    <div className="hm-page" aria-hidden="true">
      <TopBar />
      <div className="fy-wrap hm-main">
        <Bar h={230} />
        <div className="hm-grid"><Bar h={440} /><Bar h={320} /></div>
      </div>
    </div>
  )
}

export function AccountPageSkeleton() {
  return (
    <div className="hm-page" aria-hidden="true">
      <TopBar />
      <div className="ac-main" style={{ display: 'grid', gap: 24 }}>
        <Bar w={200} h={44} r={12} />
        <Bar h={300} />
        <Bar h={260} />
      </div>
    </div>
  )
}

export function AppShellSkeleton() {
  return (
    <div className="hm-page" aria-hidden="true">
      <TopBar />
      <div className="ac-main" style={{ display: 'grid', gap: 24 }}>
        <Bar w="70%" h={44} r={12} />
        <Bar h={340} />
      </div>
    </div>
  )
}
