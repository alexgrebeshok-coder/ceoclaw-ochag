import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";
import js from "@eslint/js";
import boundaries from "eslint-plugin-boundaries";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
  recommendedConfig: js.configs.recommended,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),

  {
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "react/jsx-key": "error",
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },

  {
    files: [
      "**/*.test.ts",
      "**/*.test.tsx",
      "**/__tests__/**/*.ts",
      "**/__tests__/**/*.tsx",
    ],
    rules: {
      "no-console": "off",
    },
  },

  {
    ignores: [
      ".next/**",
      ".vercel/**",
      "out/**",
      "build/**",
      "ios/**",
      "coverage/**",
      "playwright-report/**",
      "src-tauri/**",
      "**/src-tauri/**",
      "apps/pyrfor-ide/web/dist/**",
      "packages/engine/dist/**",
      "packages/engine/dist-cjs/**",
      "packages/engine/bin/**",
      "packages/engine/scripts/**",
      "packages/**/src/runtime/_archive/**",
      "next-env.d.ts",
    ],
  },

  // ─── Boundary rules: embedded engine stays isolated from dashboard code ───
  {
    plugins: { boundaries },
    settings: {
      "boundaries/elements": [
        { type: "engine",     pattern: "packages/engine/src/**" },
      ],
    },
    rules: {
      "boundaries/element-types": ["error", {
        default: "disallow",
        rules: [
          { from: "engine",     allow: ["engine"] },
        ],
      }],
    },
    files: ["packages/**/*.ts", "packages/**/*.tsx"],
  },
];
export default eslintConfig;
