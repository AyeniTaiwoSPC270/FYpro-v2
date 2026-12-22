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
  welcome:               { glyph: 'seedling', bg: 'rgba(31, 63, 168,0.15)',  stroke: '#1F3FA8', fill: 'rgba(31, 63, 168,0.35)' },
  step_completed:        { glyph: 'flag',      bg: 'rgba(31, 63, 168,0.15)',  stroke: '#1F3FA8', fill: 'rgba(31, 63, 168,0.35)' },
  payment_confirmed:     { glyph: 'diamond',   bg: 'rgba(44, 106, 75,0.15)',  stroke: '#2C6A4B', fill: 'rgba(44, 106, 75,0.35)' },
  certificate_unlocked:  { glyph: 'trophy',    bg: 'rgba(143, 95, 10,0.15)', stroke: '#8F5F0A', fill: 'rgba(143, 95, 10,0.35)' },
  referral_join:         { glyph: 'network',   bg: 'rgba(31, 63, 168,0.15)', stroke: '#1F3FA8', fill: 'rgba(31, 63, 168,0.35)' },
  referral_credit:       { glyph: 'star',      bg: 'rgba(31, 63, 168,0.15)', stroke: '#1F3FA8', fill: 'rgba(31, 63, 168,0.35)' },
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
