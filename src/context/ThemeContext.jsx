import { createContext, useContext } from 'react'

// FYPro has one light theme. The context stays so the canvas-drawn pieces
// (certificates, charts) can keep asking which palette to use.
const ThemeContext = createContext({ theme: 'light' })
const VALUE = { theme: 'light' }

export function ThemeProvider({ children }) {
  return <ThemeContext.Provider value={VALUE}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)
