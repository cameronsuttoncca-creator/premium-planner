import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base: './' lets the built app work from any web address
// (for example GitHub Pages at username.github.io/premium-planner/).
export default defineConfig({
  plugins: [react()],
  base: './',
  test: {
    include: ['src/**/*.test.js'],
  },
})
