import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  // Module boundaries: Core <- Tracker. Never Core -> Tracker.
  // app/admin, app/profile, and app/compose are composition roots.
  {
    files: [
      "lib/core/**",
      "lib/utils.ts",
      "components/core/**",
      "components/ui/**",
      "app/auth/**",
      "app/login/**",
      "app/api/members/**",
      "app/api/admin/members/**",
      "app/page.tsx",
      "app/layout.tsx",
      "app/providers.tsx",
      "middleware.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/tracker/*", "@/components/tracker/*", "@/app/tracker/*"],
              message: "Core code must not import from the tracker module.",
            },
          ],
        },
      ],
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      ".next-prod/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
