// Shield mark plus wordmark. A page on a coloured ground sets --logo-ink,
// --logo-mark and --logo-star; otherwise it is blue and navy.
export default function FyproLogo({ className, style, height, width }) {
  return (
    <svg
      viewBox="0 0 98 32" role="img" aria-label="FYPro" preserveAspectRatio="xMinYMid meet"
      className={className} style={style} height={height} width={width}
    >
      <path d="M12.5 3.6 23.2 7.1v8.9c0 6.5-4.4 11.1-10.7 13.2C6.2 27.1 1.8 22.5 1.8 16V7.1z" fill="var(--logo-mark, var(--blue))" />
      <path d="m12.5 9.6 1.83 3.84 4.22.53-3.1 2.9.81 4.17-3.76-2.04-3.76 2.04.81-4.17-3.1-2.9 4.22-.53z" fill="var(--logo-star, #fff)" />
      <text x="31" y="23.4" fontFamily="'Onest', system-ui, sans-serif" fontWeight="800" fontSize="21.5" letterSpacing="-0.6" fill="var(--logo-ink, var(--ink))">FYPro</text>
    </svg>
  )
}
