/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif']
      },
      colors: {
        maroon: {
          50: '#fdf2f4',
          100: '#fce7eb',
          200: '#f8d0d9',
          300: '#f2a8b8',
          400: '#e87690',
          500: '#d84567',
          600: '#b02446',
          700: '#8b1634',
          800: '#72132b',
          900: '#580e21',
          950: '#3b0614'
        },
        gold: {
          50: '#fcf9ee',
          100: '#f7efd2',
          200: '#eedca4',
          300: '#e3c36d',
          400: '#d7a83c',
          500: '#c79224',
          600: '#a97319',
          700: '#885617',
          800: '#704519',
          900: '#5f3a19'
        }
      }
    }
  },
  plugins: []
};
