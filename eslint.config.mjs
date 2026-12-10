import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "lucide-react",
              message:
                "Baseline uses react-icons only. Import from react-icons/lu (run `pnpm ui:icons` after `shadcn add`).",
            },
          ],
        },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // The engine is pure TypeScript: no framework, database or server imports.
    files: ["src/engine/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*", "react", "react-dom", "drizzle-orm", "drizzle-orm/*", "pg"],
              message: "src/engine must stay pure TypeScript.",
            },
            { group: ["@/*", "!@/engine/*"], message: "src/engine may only import from src/engine." },
          ],
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".data/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    // Other Claude sessions' git worktrees (claude -w): their own checkouts, linted there.
    ".claude/worktrees/**",
  ]),
])

export default eslintConfig
