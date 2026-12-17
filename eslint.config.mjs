import js from "@eslint/js";
import globals from "globals";

export default [
  js.configs.recommended,
  {
    files: ["extension/*.js"],
    languageOptions: {
      globals: { ...globals.browser, chrome: "readonly" }
    }
  }
];
