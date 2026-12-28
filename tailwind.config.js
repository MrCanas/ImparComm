/**
 * Paleta del manual de identidad de Impar Capital (la misma que Impar Team):
 * cuatro colores —negro, azul, crema y dorado— y sus opacidades. Éxito y error
 * no existen en la paleta y se mantienen solo para estados.
 * Los nombres `icam-*`, `page`, `card`, `subtle` y `text-*` se conservan para
 * no tocar cada pantalla: cambian los valores, no los nombres.
 *
 * @type {import('tailwindcss').Config}
 */
const config = {
  content: [
    "./src/modules/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        icam: {
          900: "#1C2E69",
          800: "#16255A",
          gold: "#9B7F57",
          "gold-hover": "#7F6746",
        },
        ink: "#0A0A0A",
        cream: "#E2DEDA",
        linen: "#ECE9E6",
        page: "#F6F5F4",
        card: "#FBFAF9",
        subtle: "#E2DEDA",
        ok: "#2E6B4F",
        "ok-soft": "#E6EFE9",
        danger: "#9B3535",
        "danger-soft": "#F3E4E2",
        "text-primary": "#0A0A0A",
        "text-body": "#2B2B2B",
        "text-muted": "#6A6A6A",
      },
      fontFamily: {
        sans: ["var(--font-lato)", "Segoe UI", "system-ui", "sans-serif"],
        serif: ["var(--font-baskervville)", "Baskerville", "Georgia", "serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgb(28 46 105 / 0.06), 0 4px 14px rgb(28 46 105 / 0.08)",
        lift: "0 1px 2px rgb(28 46 105 / 0.06), 0 14px 36px -18px rgb(28 46 105 / 0.28)",
        sheet: "0 24px 64px -24px rgb(28 46 105 / 0.45)",
      },
    },
  },
  plugins: [],
};

module.exports = config;
