/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#F6F4EE",
        elevated: "#EFECE3",
        cream: "#FAF8F3",
        ink: "#161614",
        secondary: "#5C5A52",
        hairline: "#D8D3C6",
        grid: "#E6E2D8",
        teal: "#1B5E63",
        terracotta: "#C44536",
        sage: "#2A7B5F",
        gold: "#C68B2C",
      },
      fontFamily: {
        serif: ["Newsreader", "Georgia", "serif"],
        sans: ["Plus Jakarta Sans", "Helvetica Neue", "Arial", "sans-serif"],
        mono: ["IBM Plex Mono", "ui-monospace", "monospace"],
      },
      transitionTimingFunction: {
        crowd: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      maxWidth: {
        page: "1180px",
      },
    },
  },
  plugins: [],
};
