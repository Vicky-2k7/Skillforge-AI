import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}", "./tests/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--bg-canvas-rgb) / <alpha-value>)",
        surface: "rgb(var(--bg-surface-rgb) / <alpha-value>)",
        elevated: "rgb(var(--bg-elevated-rgb) / <alpha-value>)",
        raised: "var(--bg-raised)",
        border: "rgb(var(--border-subtle-rgb) / <alpha-value>)",
        "border-strong": "rgb(var(--border-strong-rgb) / <alpha-value>)",
        foreground: "var(--text-primary)",
        "foreground-secondary": "var(--text-secondary)",
        "foreground-muted": "var(--text-muted)",
        primary: {
          DEFAULT: "rgb(var(--accent-primary-rgb) / <alpha-value>)",
          hover: "rgb(var(--accent-primary-hover-rgb) / <alpha-value>)",
          foreground: "var(--text-on-accent)",
          soft: "var(--accent-primary-soft)",
        },
        mint: {
          DEFAULT: "rgb(var(--accent-teal-rgb) / <alpha-value>)",
          soft: "var(--accent-teal-soft)",
        },
        teal: {
          DEFAULT: "rgb(var(--accent-teal-rgb) / <alpha-value>)",
          soft: "var(--accent-teal-soft)",
        },
        cyan: { accent: "rgb(var(--accent-teal-rgb) / <alpha-value>)" },
        blue: { accent: "rgb(var(--accent-primary-rgb) / <alpha-value>)" },
        success: "rgb(var(--status-success-rgb) / <alpha-value>)",
        warning: "rgb(var(--status-warning-rgb) / <alpha-value>)",
        danger: "rgb(var(--status-danger-rgb) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        heading: ["Manrope", "Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        lg: "var(--radius-panel)",
        md: "var(--radius-control)",
        sm: "0.45rem",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
