import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ["var(--font-display)", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        ctp: {
          crust: "#11111b",
          mantle: "#181825",
          base: "#1e1e2e",
          surface0: "#313244",
          surface1: "#45475a",
          surface2: "#585b70",
          overlay0: "#6c7086",
          overlay1: "#7f849c",
          overlay2: "#9399b2",
          subtext0: "#a6adc8",
          subtext1: "#bac2de",
          text: "#cdd6f4",
          mauve: "#cba6f7",
          green: "#a6e3a1",
          red: "#f38ba8",
          yellow: "#f9e2af",
          blue: "#89b4fa",
          peach: "#fab387",
          lavender: "#b4befe",
          teal: "#94e2d5",
          sky: "#89dceb",
          sapphire: "#74c7ec",
          maroon: "#eba0ac",
          pink: "#f5c2e7",
          flamingo: "#f2cdcd",
          rosewater: "#f5e0dc",
        },
      },
    },
  },
  plugins: [],
};

export default config;
