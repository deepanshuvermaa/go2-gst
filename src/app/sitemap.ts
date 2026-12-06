import type { MetadataRoute } from "next";
import { TOOLS } from "./tools/registry";

const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://go2-gst-production.up.railway.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/tools", ...TOOLS.map(({ slug }) => `/tools/${slug}`), "/legal/terms", "/legal/privacy"]
    .map((path) => ({ url: `${BASE}${path}`, changeFrequency: "monthly", priority: path.startsWith("/tools") ? 0.9 : 0.6 }));
}
