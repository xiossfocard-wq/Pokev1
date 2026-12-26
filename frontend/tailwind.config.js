/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}", "./lib/**/*.ts"],
  theme: {
    extend: {
      colors: {
        // Une carte au trésor : du papier, de l'encre, la mer autour.
        paper: "#EBDDBB", // fond de page
        card: "#F8F0DA", // surface posée sur le papier
        sunk: "#DDCA9F", // creux, pistes, survols
        line: { DEFAULT: "#CFB987", strong: "#A58A57" },
        ink: { DEFAULT: "#2A1A0D", soft: "#5F472D" }, // texte, texte secondaire
        sail: "#FBF4E0", // texte sur fond foncé
        sea: { DEFAULT: "#17506B", deep: "#0D3245", light: "#2C7391" }, // actions, navigation
        gold: { DEFAULT: "#A8741A", light: "#EDBE55" },
        good: { DEFAULT: "#23633A", light: "#D5E0BC" },
        bad: { DEFAULT: "#97261E", light: "#F0D2BD" },
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        body: ["var(--font-body)", "sans-serif"],
      },
      borderRadius: { sm: "3px", md: "6px", lg: "10px" },
    },
  },
  plugins: [],
};
