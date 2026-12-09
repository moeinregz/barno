/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // ===== باربری بارنو — تم آبی مازراتی لوکس =====
        bg: "#F4F9FE",
        surface: "#FFFFFF",
        navy: {
          DEFAULT: "#0E2138",
          dark: "#0A1728",
          darker: "#060D18",
          light: "#1D3A61",
        },
        ink: {
          DEFAULT: "#0E1C33",
          soft: "#5B7288",
        },
        accent: {
          DEFAULT: "#B0D1EB",
          soft: "#EAF3FB",
          dark: "#5C86AC",
        },
        gold: {
          DEFAULT: "#D8B876",
          soft: "#F6EEDC",
          dark: "#A9853F",
        },
        teal: {
          DEFAULT: "#2C5490",
          soft: "#EAF3FB",
        },
        line: "#DEE9F3",
        "line-strong": "#8FA8C4", // بردر پررنگ‌تر فیلدها
        success: "#128A56",
        "success-soft": "#DEF5E9",
        danger: "#D93A3A",
        "danger-soft": "#FBE3E3",
      },
      fontFamily: {
        sans: ["Vazirmatn", "Tahoma", "sans-serif"],
        mono: ["IBM Plex Mono", "monospace"],
      },
      borderRadius: {
        xl2: "1.25rem",
        tag: "1rem",
        blob: "2rem",
      },
      boxShadow: {
        card: "0 1px 2px rgba(14,28,51,0.04), 0 12px 28px -8px rgba(14,28,51,0.10)",
        bold: "0 22px 48px -12px rgba(14,28,51,0.28)",
        "bold-sm": "0 10px 22px -6px rgba(14,28,51,0.16)",
        "bold-lg": "0 32px 64px -16px rgba(14,28,51,0.32)",
        "bold-navy": "0 16px 34px -10px rgba(6,13,24,0.5)",
        "bold-accent": "0 12px 28px -8px rgba(176,209,235,0.55)",
        "bold-press": "0 4px 10px -3px rgba(14,28,51,0.16)",
        glow: "0 0 0 1px rgba(176,209,235,0.15), 0 20px 50px -12px rgba(176,209,235,0.35)",
      },
      backgroundImage: {
        "route-dash":
          "repeating-linear-gradient(90deg, currentColor 0 10px, transparent 10px 18px)",
      },
    },
  },
  plugins: [],
};
