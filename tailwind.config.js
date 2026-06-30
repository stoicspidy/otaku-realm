/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        otaku: {
          bg: '#0a080f',
          card: '#120f1a',
          purple: '#a855f7',
          pink: '#f43f5e',
          cyan: '#06b6d4',
          blue: '#3b82f6',
          green: '#10b981',
          gold: '#eab308'
        }
      },
      boxShadow: {
        'neon-purple': '0 0 15px rgba(168, 85, 247, 0.4)',
        'neon-cyan': '0 0 15px rgba(6, 182, 212, 0.4)',
        'neon-pink': '0 0 15px rgba(244, 63, 94, 0.4)'
      }
    },
  },
  plugins: [],
}
