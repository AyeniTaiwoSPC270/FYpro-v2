import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: false,
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectManifest: {
        // Every visitor downloads this list in the background, often on mobile data.
        // Keep it to what the app needs to open offline: no flyers, screenshots,
        // admin page, writing editor, Word or PDF library. Those load when someone
        // actually uses them, and sw.js keeps them from then on.
        globPatterns: ['assets/*.{js,css}', 'shell.html', 'favicon*', 'icons/*.png'],
        globIgnores: ['assets/Health-*', 'assets/generateReport-*', 'assets/html2canvas*', 'assets/index.es-*', 'assets/purify.es-*', 'assets/certificate-*', 'assets/Write-*', 'assets/toWord-*', 'assets/layout-*', 'assets/fromWord-*', 'assets/wordExtras-*', 'assets/lib-*', 'assets/Slides-*', 'assets/Guides-*', 'assets/toSlides-*', 'assets/jszip*', 'assets/drawFigure-*'],
      },
    }),
  ],
  test: {
    environment: 'node',
    // Orphaned git worktrees hold stale duplicates of the real suite. CI's
    // checkout never has them (a plain `actions/checkout` doesn't populate
    // nested worktree gitlinks), so excluding them here keeps a local
    // `npm run test` honest about what CI will actually run. Deliberately
    // '**/worktrees/**', not '**/.worktrees/**' — the pattern must also match
    // .claude/worktrees/<name>/ (no leading dot on "worktrees" itself), which
    // holds a real, currently-registered worktree from prior UI-fix work.
    exclude: ['**/node_modules/**', '**/dist/**', '**/worktrees/**'],
  },
})
