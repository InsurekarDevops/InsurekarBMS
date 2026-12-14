import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

/**
 * Lint is for correctness, not formatting.
 *
 * `eslint-plugin-prettier` was removed on purpose: it runs Prettier inside
 * ESLint for every file, which made `eslint .` take many minutes on this repo.
 * That is also why formatting is not a lint rule here — Prettier has its own
 * command (`npm run format`), and the tree is not yet uniformly formatted, so a
 * hard `--check` gate would fail on ~100 pre-existing files.
 */
export default tseslint.config(
  {
    ignores: [
      "dist",
      ".next",
      "node_modules",
      "next-env.d.ts",
      "coverage",
      // Frozen reference copies of the old app: not part of this build.
      "Lovable BMS",
      "Previous version",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
);
