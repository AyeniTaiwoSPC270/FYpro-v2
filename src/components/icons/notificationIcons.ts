import type { GlyphName } from './types'

export type NotificationType =
  | 'welcome'
  | 'step_completed'
  | 'payment_confirmed'
  | 'certificate_unlocked'
  | 'referral_join'
  | 'referral_credit'
  | 'announcement'

export interface NotificationIconStyle {
  glyph: GlyphName
  bg: string
  stroke: string
  fill: string
}

// SINGLE SOURCE OF TRUTH for which glyph + colors each notification type
// uses. Read by NotificationPanel.jsx. `bg` is the circle behind the
// icon and `fill` is a deeper tint of the same colour, so the icon stands out.
export const NOTIFICATION_ICONS: Record<NotificationType, NotificationIconStyle> = {
  welcome:               { glyph: 'seedling', bg: 'var(--blue-wash)', stroke: 'var(--blue)', fill: 'var(--mark-blue)' },
  step_completed:        { glyph: 'flag',      bg: 'var(--blue-wash)', stroke: 'var(--blue)', fill: 'var(--mark-blue)' },
  payment_confirmed:     { glyph: 'diamond',   bg: 'var(--green-wash)', stroke: 'var(--green)', fill: 'var(--mark-green)' },
  certificate_unlocked:  { glyph: 'trophy',    bg: 'var(--amber-wash)', stroke: 'var(--amber)', fill: 'var(--mark-amber)' },
  referral_join:         { glyph: 'network',   bg: 'var(--blue-wash)', stroke: 'var(--blue)', fill: 'var(--mark-blue)' },
  referral_credit:       { glyph: 'star',      bg: 'var(--blue-wash)', stroke: 'var(--blue)', fill: 'var(--mark-blue)' },
  announcement:          { glyph: 'megaphone', bg: 'var(--blue-wash)', stroke: 'var(--blue)', fill: 'var(--mark-blue)' },
}

const FALLBACK: NotificationIconStyle = {
  glyph: 'bell',
  bg: 'var(--ground-deep)',
  stroke: 'var(--ink-3)',
  fill: 'var(--rule-strong)',
}

// Safe lookup — never throws, so unknown/future notification types degrade
// gracefully to a neutral bell instead of crashing the panel.
export function getNotificationIcon(type: string): NotificationIconStyle {
  return NOTIFICATION_ICONS[type as NotificationType] ?? FALLBACK
}
