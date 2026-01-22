/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#e6f2f1',
          100: '#cce5e4',
          200: '#99cbc9',
          300: '#66b0ad',
          400: '#339692',
          500: '#005551', // Main brand color
          600: '#004744',
          700: '#003937',
          800: '#002b2a',
          900: '#001d1c',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
