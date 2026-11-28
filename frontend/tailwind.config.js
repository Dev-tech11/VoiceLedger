/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: "#123F32",
          dark: "#0C2D23",
          light: "#1A5645",
        },
        ivory: {
          DEFAULT: "#F8F6EF",
          muted: "#EFECE1",
        },
        mint: {
          DEFAULT: "#E8F3ED",
          border: "#CBE2D5",
        },
        ink: {
          DEFAULT: "#17231E",
          muted: "#55645E",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "DM Sans",
          "Noto Sans Tamil",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 1px 3px rgba(18, 63, 50, 0.06), 0 4px 14px rgba(18, 63, 50, 0.04)",
      },
    },
  },
  plugins: [],
};
