/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        s1: { 50: "#eef5ff", 100: "#d9e8ff", 500: "#2f6fdf", 600: "#1f5bc4", 700: "#184a9f" }, // Stage 1 — blue
        s2: { 50: "#ecfbf8", 100: "#cff3ec", 500: "#14a08a", 600: "#0f8573", 700: "#0d6a5d" }, // Stage 2 — teal
        navy: { 50: "#eef1f7", 100: "#d5dcea", 600: "#22345e", 700: "#1a2a4d", 800: "#121e38", 900: "#0b1428" }, // integrated
      },
      fontFamily: { sans: ['"Pretendard"', '"Noto Sans KR"', "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
};
