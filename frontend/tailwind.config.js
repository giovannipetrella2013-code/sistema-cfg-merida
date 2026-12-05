/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cfg: {
          950: '#041a30',
          900: '#062a4a',
          800: '#0b3b6f',
          700: '#14508f',
          600: '#1f65ad',
          100: '#e7eef7',
          50: '#f4f7fb',
        },
        gold: '#c8a24a',
        vigente: '#2e7d32',
        vencido: '#c62828',
        renovado: '#f9a825',
        historico: '#6b7280',
      },
      fontFamily: {
        sans: ['Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(6,42,74,0.06), 0 8px 24px -12px rgba(6,42,74,0.18)',
      },
    },
  },
  plugins: [],
};
