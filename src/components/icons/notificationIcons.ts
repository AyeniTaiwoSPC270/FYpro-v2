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
// uses. Read by NotificationPanel.jsx. `bg` is the icon chip's circle
// background (0.15 alpha tint); `fill` is the glyph's own duotone paint
// (0.35 alpha, same hue) — kept distinct so the glyph reads clearly against
// its chip instead of blending into it.
export const NOTIFICATION_ICONS: Record<NotificationType, NotificationIconStyle> = {
  welcome:               { glyph: 'seedling', bg: 'rgba(21, 86, 255,0.15)',  stroke: '#1556FF', fill: 'rgba(21, 86, 255,0.35)' },
  step_completed:        { glyph: 'flag',      bg: 'rgba(21, 86, 255,0.15)',  stroke: '#1556FF', fill: 'rgba(21, 86, 255,0.35)' },
  payment_confirmed:     { glyph: 'diamond',   bg: 'rgba(10, 122, 79,0.15)',  stroke: '#0A7A4F', fill: 'rgba(10, 122, 79,0.35)' },
  certificate_unlocked:  { glyph: 'trophy',    bg: 'rgba(163, 82, 0,0.15)', stroke: '#A35200', fill: 'rgba(163, 82, 0,0.35)' },
  referral_join:         { glyph: 'network',   bg: 'rgba(21, 86, 255,0.15)', stroke: '#1556FF', fill: 'rgba(21, 86, 255,0.35)' },
  referral_credit:       { glyph: 'star',      bg: 'rgba(21, 86, 255,0.15)', stroke: '#1556FF', fill: 'rgba(21, 86, 255,0.35)' },
  announcement:          { glyph: 'megaphone', bg: 'rgba(236, 72, 153,0.15)', stroke: '#EC4899', fill: 'rgba(236, 72, 153,0.35)' },
}

const FALLBACK: NotificationIconStyle = {
  glyph: 'bell',
  bg: 'var(--bg-input)',
  stroke: 'var(--text-muted)',
  fill: 'rgba(100, 105, 115,0.25)',
}

// Safe lookup — never throws, so unknown/future notification types degrade
// gracefully to a neutral bell instead of crashing the panel.
export function getNotificationIcon(type: string): NotificationIconStyle {
  return NOTIFICATION_ICONS[type as NotificationType] ?? FALLBACK
}
