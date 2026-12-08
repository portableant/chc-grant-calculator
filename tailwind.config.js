/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        heritage: {
          50: '#f4f7f6',
          100: '#e2ece9',
          200: '#c5dad4',
          300: '#9bbfb6',
          400: '#6c9d92',
          500: '#4a8075',
          600: '#38665d',
          700: '#2d524b',
          800: '#26433e',
          900: '#213834',
        },
      },
    },
  },
  plugins: [],
};
