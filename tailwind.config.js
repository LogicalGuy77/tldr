/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/remotion/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: "#f2eadb",
        card: "#fbf6ec",
        ink: "#2a1a2e",
        soft: "#65566a",
        pink: "#ff48b0",
        berry: "#b0106a",
        sun: "#ffe14d",
        leaf: "#3d6b22",
        danger: "#b3261e",
        plane: {
          bg: "#050811",
          surface: "#0b1120",
          panel: "#11192e",
          cyan: "#58C4DD",
          blue: "#236B8E",
          yellow: "#FFFF00",
          gold: "#F0AC5F",
          green: "#83C167",
          coral: "#FC6255",
          purple: "#9A72AC",
        },
      },
      boxShadow: {
        hard: "4px 4px 0 #2a1a2e",
        "hard-lg": "8px 8px 0 #2a1a2e",
        "hard-pink": "8px 8px 0 #ff48b0",
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        space: ["var(--font-space)", "Consolas", "monospace"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};
