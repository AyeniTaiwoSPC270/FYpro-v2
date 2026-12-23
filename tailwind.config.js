const blue  = { 50: '#EAF0FF', 100: '#D5E2FF', 200: '#A9C2FF', 300: '#1556FF', 400: '#1556FF', 500: '#1556FF', 600: '#1556FF', 700: '#0E41CC', 800: '#0E41CC', 900: '#EAF0FF', 950: '#EAF0FF' }
const green  = { 50: '#E3F7EE', 100: '#E3F7EE', 300: '#0A7A4F', 400: '#0A7A4F', 500: '#0A7A4F', 600: '#0A7A4F', 700: '#075C3B', 900: '#E3F7EE', 950: '#E3F7EE' }
const red  = { 50: '#FFEDEF', 100: '#FFEDEF', 300: '#D0283A', 400: '#D0283A', 500: '#D0283A', 600: '#D0283A', 700: '#A01C2B', 900: '#FFEDEF', 950: '#FFEDEF' }
const amber = { 50: '#FFF2DD', 100: '#FFF2DD', 300: '#A35200', 400: '#A35200', 500: '#A35200', 600: '#A35200', 700: '#7A3D00' }

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        serif: ["'Onest'", "system-ui", "sans-serif"],
        sans:  ["'Onest'", "system-ui", "sans-serif"],
        mono:  ["'Onest'", "system-ui", "sans-serif"],
      },
      colors: {
        blue, green, red, amber,
        page:         "#F3F6FE",
        sidebar:      "#F3F6FE",
        card:         "#FFFFFF",
        input:        "#FFFFFF",
        surface:      "#FFFFFF",
        "blue-brand": "#1556FF",
        "blue-light": "#1556FF",
        "green-brand":"#0A7A4F",
        "amber-brand":"#A35200",
        "red-brand":  "#D0283A",
        "border-dim": "#E1E7F5",
      },
      borderRadius: { md: "8px", lg: "10px", xl: "12px", "2xl": "16px", "3xl": "20px" },
      animation: {
        "fade-up":   "fadeUp 0.4s ease forwards",
        "fade-in":   "fadeIn 0.3s ease forwards",
        "bounce-dot":"bounceDot 1.2s ease-in-out infinite",
        shimmer:     "shimmer 1.5s infinite",
      },
      keyframes: {
        fadeUp: {
          "0%":   { opacity: "0", transform: "translateY(12px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        fadeIn: {
          "0%":   { opacity: "0" },
          "100%": { opacity: "1" },
        },
        bounceDot: {
          "0%, 80%, 100%": { transform: "translateY(0)" },
          "40%":           { transform: "translateY(-8px)" },
        },
        shimmer: {
          "0%":   { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
    },
  },
  plugins: [],
}
