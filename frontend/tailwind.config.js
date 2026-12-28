/** @type {import('tailwindcss').Config} */

// Colours are defined once as CSS variables in src/index.css (light + dark) and
// exposed here, so every utility (bg-surface, text-fg-muted, border-line, ...)
// follows the active theme and still supports opacity modifiers like bg-accent/10.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  darkMode: "class",
  theme: {
    // Hard edges everywhere; only true circles (dots, status) are round.
    borderRadius: { none: "0", DEFAULT: "0", full: "9999px" },
    extend: {
      colors: {
        canvas: token("canvas"),
        surface: {
          DEFAULT: token("surface"),
          2: token("surface-2"),
          3: token("surface-3"),
        },
        line: {
          DEFAULT: token("line"),
          strong: token("line-strong"),
        },
        fg: {
          DEFAULT: token("fg"),
          muted: token("fg-muted"),
          subtle: token("fg-subtle"),
        },
        inverse: {
          DEFAULT: token("inverse"),
          fg: token("inverse-fg"),
        },
        accent: {
          DEFAULT: token("accent"),
          fg: token("accent-fg"),
        },
        success: token("success"),
        warning: token("warning"),
        danger: token("danger"),
        // The one full-bleed coral screen, the same in both themes.
        flood: { DEFAULT: "#FF5C7A", fg: "#1B0510" },
      },
      fontFamily: {
        sans: [
          '"Archivo Variable"',
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        serif: ['"STIX Two Text"', "Georgia", "serif"],
        mono: [
          '"Geist Mono Variable"',
          "ui-monospace",
          '"SF Mono"',
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
      fontSize: {
        "2xs": ["0.6875rem", { lineHeight: "1rem" }], // 11px, labels only
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "translateY(8px) scale(0.98)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        shimmer: {
          from: { backgroundPosition: "200% 0" },
          to: { backgroundPosition: "-200% 0" },
        },
        "pulse-ring": {
          "0%": { transform: "scale(1)", opacity: "0.55" },
          "100%": { transform: "scale(2.6)", opacity: "0" },
        },
      },
      animation: {
        "fade-up": "fade-up 280ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
        "fade-in": "fade-in 180ms ease-out both",
        "scale-in": "scale-in 200ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
        shimmer: "shimmer 1.6s linear infinite",
        "pulse-ring": "pulse-ring 1.8s cubic-bezier(0.2, 0.6, 0.4, 1) infinite",
      },
    },
  },
  plugins: [],
};
