/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        amazon: {
          dark: '#131921',
          sub: '#232f3e',
          hover: '#37475a',
          search: '#febd69',
          searchHover: '#f3a847',
          yellow: '#ffd814',
          yellowHover: '#f7ca00',
          orange: '#ffa41c',
          orangeHover: '#ff8f00',
          smile: '#ff9900',
          link: '#007185',
          linkHover: '#c7511f',
          green: '#007600',
          red: '#b12704',
          dealRed: '#cc0c39',
          bg: '#0f1111',
          card: '#1b2432',
          cardBorder: '#2d3b4e',
          lightBg: '#eaeded',
          lightCard: '#ffffff',
          lightBorder: '#d5d9d9',
          lightText: '#0f1111',
          lightMuted: '#565959'
        },
        dark: {
          bg: '#0B0F17',
          panel: '#111827',
          card: '#161F30',
          cardHover: '#1C273D',
          border: '#223049',
          borderSubtle: '#192438',
          textMuted: '#94A3B8',
          textMain: '#F8FAFC'
        },
        aws: {
          orange: '#FF9900',
          orangeDark: '#EC7211',
          squidInk: '#232F3E',
          blue: '#1A73E8'
        }
      },
      boxShadow: {
        'amazon-btn': '0 2px 5px rgba(213,217,217,.5)',
        'amazon-focus': '0 0 0 3px #c8f3fa, 0 1px 2px rgba(15,17,17,.15) inset',
        'amazon-search': '0 0 0 2px #ff9900',
        'card-glow': '0 0 20px -5px rgba(255, 153, 0, 0.25)',
        'cyan-glow': '0 0 20px -5px rgba(6, 182, 212, 0.2)',
        'emerald-glow': '0 0 20px -5px rgba(16, 185, 129, 0.2)',
        'rose-glow': '0 0 20px -5px rgba(244, 63, 94, 0.25)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'ping-slow': 'ping 2s cubic-bezier(0, 0, 0.2, 1) infinite',
      }
    },
  },
  plugins: [],
}

