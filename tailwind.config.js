// Palette e caratteri del manifesto (public/images/preview.png): blu notte, crema, un solo accento oro, mattone per gli errori.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        deep: "#0b1129",
        night: "#111a3a",
        raised: "#1b2750",
        "raised-hover": "#243365",
        line: "rgb(247 232 200 / 0.14)",
        cream: "#f7e8c8",
        soft: "#c8c2b6",
        muted: "#9a9db0",
        gold: "#e0a030",
        "gold-hover": "#ebb24c",
        brick: "#e58a78",
      },
      fontFamily: {
        read: ['"Iowan Old Style"', '"Palatino Linotype"', "Palatino", "Georgia", "serif"],
      },
      fontSize: {
        xs: ["13px", "18px"],
      },
      transitionTimingFunction: {
        DEFAULT: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};
