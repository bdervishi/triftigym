import { FlatCompat } from "@eslint/eslintrc";
import { fileURLToPath } from "node:url";
import path from "node:path";

const baseDirectory = path.dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory });
const config = [
  { ignores: [".next/**", "node_modules/**", "coverage/**", "android/**/build/**", "ios/App/App/public/**", "mobile/plugins/**/build/**"] },
  ...compat.extends("next/core-web-vitals"),
];

export default config;
