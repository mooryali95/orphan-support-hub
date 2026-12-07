import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // CI6: نسخ العمل المؤقتة لفروعٍ أخرى لا تدخل الاختبار.
    exclude: ["**/node_modules/**", "**/dist/**", ".claude/worktrees/**", ".output/**"],
  },
});
