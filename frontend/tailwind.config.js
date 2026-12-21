/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
      },
      colors: {
        enterprise: {
          navy: "#142D50",
          midnight: "#1D416B",
          blue: "#2585D8",
          light: "#EAF4FF",
          soft: "#D5E9FA",
          offwhite: "#F4F7FB",
          panel: "#FFFFFF",
          text: "#172B45",
          grey: "#64748B",
          border: "#DCE6F0",
          hover: "#F0F6FC",
        },
        cad: {
          bg: "#F4F7FB",
          panel: "#FFFFFF",
          surface: "#F0F6FC",
          border: "#DCE6F0",
          accent: "#2585D8",
          cyan: "#2585D8",
          muted: "#64748B",
        },
      },
    },
  },
  plugins: [],
};
