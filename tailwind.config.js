const pen   = { 50: '#EEF1FA', 100: '#DDE4F5', 200: '#BAC7EA', 300: '#1F3FA8', 400: '#1F3FA8', 500: '#1F3FA8', 600: '#1F3FA8', 700: '#17307F', 800: '#17307F', 900: '#EEF1FA', 950: '#EEF1FA' }
const tick  = { 50: '#EDF4EF', 100: '#EDF4EF', 300: '#2C6A4B', 400: '#2C6A4B', 500: '#2C6A4B', 600: '#2C6A4B', 700: '#21523A', 900: '#EDF4EF', 950: '#EDF4EF' }
const mark  = { 50: '#FAEFEE', 100: '#FAEFEE', 300: '#B2332B', 400: '#B2332B', 500: '#B2332B', 600: '#B2332B', 700: '#8C241E', 900: '#FAEFEE', 950: '#FAEFEE' }
const amber = { 50: '#F8F2E3', 100: '#F8F2E3', 300: '#8F5F0A', 400: '#8F5F0A', 500: '#8F5F0A', 600: '#8F5F0A', 700: '#6E4906' }

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        serif: ["'Literata'", "Georgia", "serif"],
        sans:  ["'Public Sans'", "system-ui", "sans-serif"],
        mono:  ["'Public Sans'", "system-ui", "sans-serif"],
      },
      colors: {
        blue: pen, green: tick, red: mark, amber,
        page:         "#F1F2EF",
        sidebar:      "#F1F2EF",
        card:         "#FFFFFF",
        input:        "#FFFFFF",
        surface:      "#FFFFFF",
        "blue-brand": "#1F3FA8",
        "blue-light": "#1F3FA8",
        "green-brand":"#2C6A4B",
        "amber-brand":"#8F5F0A",
        "red-brand":  "#B2332B",
        "border-dim": "#DADDD6",
      },
      borderRadius: { md: "4px", lg: "5px", xl: "6px", "2xl": "8px", "3xl": "8px" },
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
