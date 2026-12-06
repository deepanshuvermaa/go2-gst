import type { MetadataRoute } from "next";

const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://go2-gst-production.up.railway.app";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: ["/", "/tools", "/legal"], disallow: ["/api/", "/dashboard", "/admin"] }, sitemap: `${BASE}/sitemap.xml` };
}
