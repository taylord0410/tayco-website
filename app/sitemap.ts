import type { MetadataRoute } from "next";

const BASE_URL = "https://www.tayroofing.org";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const routes: Array<{ path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }> = [
    { path: "/", priority: 1.0, changeFrequency: "weekly" },
    { path: "/commercial", priority: 0.9, changeFrequency: "weekly" },
    { path: "/residential", priority: 0.9, changeFrequency: "weekly" },
    { path: "/properties", priority: 0.9, changeFrequency: "weekly" },
    { path: "/properties/single-family", priority: 0.8, changeFrequency: "monthly" },
    { path: "/properties/duplexes", priority: 0.8, changeFrequency: "monthly" },
    { path: "/properties/townhouses", priority: 0.8, changeFrequency: "monthly" },
    { path: "/properties/commercial", priority: 0.8, changeFrequency: "monthly" },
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
