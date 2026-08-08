/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#F5F6F8",
        surface: "#FFFFFF",
        navy: {
          DEFAULT: "#16213E",
          dark: "#0F1830",
        },
        ink: {
          DEFAULT: "#16213E",
          soft: "#5B6472",
        },
        accent: {
          DEFAULT: "#E8A33D",
          soft: "#FBEBD3",
        },
        teal: {
          DEFAULT: "#2E8B8B",
          soft: "#DEF0EF",
        },
        line: "#E2E5EA",
        success: "#2F9E44",
        danger: "#D64545",
      },
      fontFamily: {
        sans: ["Vazirmatn", "Tahoma", "sans-serif"],
        mono: ["IBM Plex Mono", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(22,33,62,0.04), 0 4px 16px rgba(22,33,62,0.06)",
      },
    },
  },
  plugins: [],
};
