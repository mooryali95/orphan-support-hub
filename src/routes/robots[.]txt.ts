import { createFileRoute } from "@tanstack/react-router";

/**
 * robots.txt من الخادم: سطر Sitemap مطلقٌ من PUBLIC_BASE_URL، وإن لم يُضبط
 * فمن أصل الطلب نفسه (siteOriginOf). مجموعةٌ واحدة لكلّ الزواحف، وصفحات
 * الأطفال لا تُمنع هنا عمداً: تُزحف وتحمل noindex.
 */
export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const [{ appBaseUrl }, { siteOriginOf, robotsTxt }] = await Promise.all([
          import("@/lib/env.server"),
          import("@/lib/site-meta"),
        ]);
        let configured: string | null = null;
        try {
          configured = appBaseUrl();
        } catch {
          configured = null;
        }
        return new Response(robotsTxt(siteOriginOf(configured, request.url)), {
          headers: {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
