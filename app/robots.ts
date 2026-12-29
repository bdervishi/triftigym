import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-meta";

/** The areas behind the login hold nothing for search engines. Pages with a personal link carry their own noindex. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/gym", "/member", "/installateur", "/api/", "/auth/"] }, sitemap: `${SITE_URL}/sitemap.xml` };
}
