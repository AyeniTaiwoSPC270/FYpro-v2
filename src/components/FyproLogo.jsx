const SHIELD_D = 'M80.57,117A8,8,0,0,1,91,112.57l29,11.61V96a8,8,0,0,1,16,0v28.18l29-11.61A8,8,0,1,1,171,127.43l-30.31,12.12L158.4,163.2a8,8,0,1,1-12.8,9.6L128,149.33,110.4,172.8a8,8,0,1,1-12.8-9.6l17.74-23.65L85,127.43A8,8,0,0,1,80.57,117ZM224,56v56c0,52.72-25.52,84.67-46.93,102.19-23.06,18.86-46,25.27-47,25.53a8,8,0,0,1-4.2,0c-1-.26-23.91-6.67-47-25.53C57.52,196.67,32,164.72,32,112V56A16,16,0,0,1,48,40H208A16,16,0,0,1,224,56Zm-16,0L48,56l0,56c0,37.3,13.82,67.51,41.07,89.81A128.25,128.25,0,0,0,128,223.62a129.3,129.3,0,0,0,39.41-22.2C194.34,179.16,208,149.07,208,112Z'

export default function FyproLogo({ className, style, height, width }) {
  return (
    <svg
      viewBox="0 0 104 32" role="img" aria-label="FYPro" preserveAspectRatio="xMinYMid meet"
      className={className} style={style} height={height} width={width}
    >
      <path d={SHIELD_D} fill="var(--pen)" transform="translate(-2 1) scale(0.118)" />
      <text x="31" y="23.5" fontFamily="'Literata', Georgia, serif" fontWeight="700" fontSize="22" fill="var(--ink)">FYPro</text>
    </svg>
  )
}
