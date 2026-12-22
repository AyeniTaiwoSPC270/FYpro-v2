import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useApp } from '../../context/AppContext'
import { useReveal, revealStyle, LockIcon, ArrowRightIcon, PlayIcon, ZapIcon, DownloadIcon } from './_shared'

const QUICK_ACTIONS_BASE = [
  {
    label: 'Continue where you left off',
    sub: 'Active Step',
    pathKey: 'active',
    lockable: false,
    iconBg: 'rgba(44, 106, 75,0.15)',
    iconColor: '#2C6A4B',
    cardBg: 'var(--bg-input)',
    border: 'rgba(44, 106, 75,0.28)',
    hoverBorder: 'rgba(44, 106, 75,0.55)',
    ctaLabel: 'Continue',
    ctaBg: '#2C6A4B',
    ctaColor: '#fff',
    ctaBorder: 'none',
    Icon: PlayIcon,
  },
  {
    label: 'Jump to Defence Simulator',
    sub: 'Preview the three-examiner panel',
    lockable: true,
    iconBg: 'rgba(31, 63, 168,0.15)',
    iconColor: '#1F3FA8',
    cardBg: 'var(--bg-input)',
    border: 'rgba(31, 63, 168,0.24)',
    hoverBorder: 'rgba(31, 63, 168,0.5)',
    ctaLabel: 'Preview',
    ctaBg: 'transparent',
    ctaColor: '#1F3FA8',
    ctaBorder: '1.5px solid rgba(31, 63, 168,0.38)',
    Icon: ZapIcon,
    onClickKey: 'defense',
  },
  {
    label: 'Download Progress Report',
    sub: 'Export your research summary as PDF',
    lockable: false,
    onClickKey: 'download',
    iconBg: 'rgba(143, 95, 10,0.15)',
    iconColor: '#8F5F0A',
    cardBg: 'var(--bg-input)',
    border: 'rgba(143, 95, 10,0.24)',
    hoverBorder: 'rgba(143, 95, 10,0.5)',
    ctaLabel: 'Export PDF',
    ctaBg: 'transparent',
    ctaColor: '#8F5F0A',
    ctaBorder: '1.5px solid rgba(143, 95, 10,0.38)',
    Icon: DownloadIcon,
  },
]

export default function DashQuickActions({ STEPS, allComplete, showToastMessage, onDownloadReport, navTarget = '/app' }) {
  const navigate = useNavigate()
  const { navigateStep } = useApp()
  const activeStep = STEPS.find((s) => s.status === 'active') ?? STEPS[STEPS.length - 1]
  const QUICK_ACTIONS = QUICK_ACTIONS_BASE.map((a) =>
    a.pathKey === 'active'
      ? { ...a, path: navTarget, sub: `Step ${activeStep?.id} — ${activeStep?.name}` }
      : a
  )

  const [dlState, setDlState] = useState('idle') // 'idle' | 'loading' | 'success' | 'error'

  const handleDownload = async () => {
    if (dlState === 'loading') return
    setDlState('loading')
    try {
      await onDownloadReport()
      setDlState('success')
      setTimeout(() => setDlState('idle'), 3000)
    } catch {
      setDlState('error')
      setTimeout(() => setDlState('idle'), 3000)
    }
  }

  const [sectionRef, sectionVisible] = useReveal()
  const [r0, v0] = useReveal()
  const [r1, v1] = useReveal()
  const [r2, v2] = useReveal()
  const cardReveals = [[r0, v0], [r1, v1], [r2, v2]]

  return (
    <section ref={sectionRef} style={revealStyle(sectionVisible)} aria-labelledby="quick-actions-heading">
      <h2 id="quick-actions-heading" className="font-serif text-[1.45rem] text-white mb-4 leading-[1.2]">
        Quick Actions
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {QUICK_ACTIONS.map((action, i) => {
          const isLockedAction = action.lockable && !allComplete
          const [cardRef, cardVisible] = cardReveals[i] || [null, true]

          return (
            <div key={action.label} ref={cardRef} style={revealStyle(cardVisible)}>
              <motion.button
                whileHover={!isLockedAction ? { y: -2, borderColor: action.hoverBorder } : {}}
                whileTap={!isLockedAction ? { scale: 0.97 } : {}}
                aria-label={action.label}
                aria-disabled={isLockedAction}
                onClick={
                  isLockedAction
                    ? () => showToastMessage('Complete all 5 steps to unlock this feature')
                    : action.onClickKey === 'download'
                    ? handleDownload
                    : action.onClickKey === 'defense'
                    ? () => { sessionStorage.setItem('intentional_app_entry', 'true'); navigateStep(4); navigate(navTarget) }
                    : action.path
                    ? () => { if (action.path === '/app' || action.path === navTarget) sessionStorage.setItem('intentional_app_entry', 'true'); navigate(action.path) }
                    : undefined
                }
                className={`relative flex flex-col items-start gap-3 md:gap-4 p-4 md:p-6 rounded-2xl text-left transition-all duration-200 w-full dash-quick-card ${
                  isLockedAction ? 'cursor-not-allowed' : 'cursor-pointer'
                }`}
                style={{
                  background: action.cardBg,
                  border: '1px solid',
                  borderColor: isLockedAction ? 'var(--border-color)' : action.border,
                  opacity: isLockedAction ? 0.6 : 1,
                }}
              >
                {isLockedAction && (
                  <div className="absolute top-4 right-4 text-slate-600">
                    <LockIcon size={15} />
                  </div>
                )}

                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center dash-quick-icon"
                  style={{ background: action.iconBg, color: action.iconColor }}
                >
                  <action.Icon />
                </div>

                <div className="flex-1">
                  <div className="font-sans text-[0.88rem] font-semibold text-white mb-[5px] leading-[1.3]">{action.label}</div>
                  <div className="font-sans text-[0.72rem] text-slate-500 leading-[1.45]">{action.sub}</div>
                </div>

                {action.onClickKey === 'download' ? (
                  <span
                    className="inline-flex items-center gap-1.5 px-4 py-[7px] rounded-lg font-sans text-[0.76rem] font-semibold transition-all duration-200"
                    style={{
                      background: dlState === 'success' ? 'rgba(44, 106, 75,0.15)'
                               : dlState === 'error'   ? 'rgba(178, 51, 43,0.15)'
                               : action.ctaBg,
                      color: dlState === 'success' ? '#2C6A4B'
                           : dlState === 'error'   ? '#B2332B'
                           : dlState === 'loading' ? 'rgba(143, 95, 10,0.6)'
                           : action.ctaColor,
                      border: dlState === 'success' ? '1.5px solid rgba(44, 106, 75,0.4)'
                            : dlState === 'error'   ? '1.5px solid rgba(178, 51, 43,0.4)'
                            : action.ctaBorder,
                      opacity: isLockedAction ? 0.5 : 1,
                      cursor: dlState === 'loading' ? 'wait' : isLockedAction ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {dlState === 'loading' ? (
                      <><svg className="animate-spin" style={{width:11,height:11}} viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray="32" strokeDashoffset="12"/></svg> Generating...</>
                    ) : dlState === 'success' ? (
                      <><svg style={{width:11,height:11}} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg> Downloaded!</>
                    ) : dlState === 'error' ? (
                      <><svg style={{width:11,height:11}} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg> Failed — Retry</>
                    ) : (
                      <>{action.ctaLabel} <DownloadIcon /></>
                    )}
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-1.5 px-4 py-[7px] rounded-lg font-sans text-[0.76rem] font-semibold"
                    style={{ background: action.ctaBg, color: action.ctaColor, border: action.ctaBorder, opacity: isLockedAction ? 0.5 : 1, cursor: isLockedAction ? 'not-allowed' : 'default' }}
                  >
                    {action.ctaLabel} <ArrowRightIcon size={11} />
                  </span>
                )}
              </motion.button>
            </div>
          )
        })}
      </div>
    </section>
  )
}
