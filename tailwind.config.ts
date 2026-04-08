import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ctp: {
          base: "#1e1e2e",
          surface0: "#313244",
          surface1: "#45475a",
          overlay0: "#6c7086",
          text: "#cdd6f4",
          subtext0: "#a6adc8",
          mauve: "#cba6f7",
          green: "#a6e3a1",
          red: "#f38ba8",
          yellow: "#f9e2af",
          blue: "#89b4fa",
          peach: "#fab387",
          lavender: "#b4befe",
        },
      },
    },
  },
  plugins: [],
};

export default config;
