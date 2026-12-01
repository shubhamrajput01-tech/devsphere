import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          300: "#c2caff",
          400: "#9aa6f2",
          500: "#5f68c8",
          600: "#4b55a7",
          700: "#3b4387",
        },
        accent: {
          400: "#8acdd2",
          500: "#3f7d87",
          600: "#346a73",
        },
        surface: {
          base: "rgb(var(--bg-rgb) / <alpha-value>)",
          panel: "rgb(var(--panel-rgb) / <alpha-value>)",
          raised: "rgb(var(--raised-rgb) / <alpha-value>)",
          hover: "rgb(var(--hover-rgb) / <alpha-value>)",
          line: "rgb(var(--line-rgb) / <alpha-value>)",
        },
        fg: {
          DEFAULT: "rgb(var(--text-rgb) / <alpha-value>)",
          muted: "rgb(var(--muted-rgb) / <alpha-value>)",
          subtle: "rgb(var(--subtle-rgb) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        panel: "0 12px 30px -22px rgba(4,7,12,.38), inset 0 1px 0 rgba(229,234,241,.04)",
        glow: "0 8px 22px -14px rgba(95,104,200,.5)",
        xl: "0 16px 34px -24px rgba(4,7,12,.5)",
        "2xl": "0 20px 44px -28px rgba(4,7,12,.6)",
      },
    },
  },
  plugins: [],
};

export default config;
