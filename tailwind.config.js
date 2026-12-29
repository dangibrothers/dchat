/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        dchat: {
          emerald: '#00a884',
          emeraldDark: '#008069',
          teal: '#025144',
          bubbleOutLight: '#d9fdd3',
          bubbleOutDark: '#005c4b',
          bubbleInLight: '#ffffff',
          bubbleInDark: '#202c33',
          bgLight: '#efeae2',
          bgDark: '#0b141a',
          panelLight: '#ffffff',
          panelDark: '#111b21',
          headerLight: '#f0f2f5',
          headerDark: '#202c33',
          borderLight: '#e9edef',
          borderDark: '#222d34',
          tickBlue: '#53bdeb',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
