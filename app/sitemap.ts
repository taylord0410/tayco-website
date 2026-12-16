import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-url";

const BASE_URL = SITE_URL?.origin ?? "https://www.taycoturnkey.com";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const routes: Array<{ path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }> = [
    { path: "/", priority: 1.0, changeFrequency: "weekly" },
    { path: "/single-family", priority: 0.9, changeFrequency: "weekly" },
    { path: "/multifamily", priority: 0.9, changeFrequency: "weekly" },
    { path: "/townhomes", priority: 0.9, changeFrequency: "weekly" },
    { path: "/commercial", priority: 0.9, changeFrequency: "weekly" },
    { path: "/roofing", priority: 0.9, changeFrequency: "monthly" },
    { path: "/properties", priority: 0.85, changeFrequency: "weekly" },
    { path: "/estimate", priority: 0.9, changeFrequency: "monthly" },
    { path: "/investor", priority: 0.8, changeFrequency: "monthly" },
    { path: "/vendor-application", priority: 0.7, changeFrequency: "monthly" },
    { path: "/privacy", priority: 0.4, changeFrequency: "yearly" },
  ];

  return routes.map(({ path, priority, changeFrequency }) => ({
    url: `${BASE_URL}${path}`,
    lastModified: now,
    changeFrequency,
    priority,
  }));
}
