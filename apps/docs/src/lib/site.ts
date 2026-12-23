import { appName, gitConfig } from "./shared";

const DEFAULT_SITE_URL = "https://react-render-layer.dev";

function getRawSiteUrl(): string {
  if (typeof import.meta !== "undefined" && import.meta.env?.VITE_SITE_URL) {
    return String(import.meta.env.VITE_SITE_URL);
  }
  if (typeof process !== "undefined" && process.env?.SITE_URL) {
    return process.env.SITE_URL;
  }
  return DEFAULT_SITE_URL;
}

export const siteUrl = getRawSiteUrl().replace(/\/+$/, "");

export const siteConfig = {
  name: appName,
  shortName: "Render Layer",
  description:
    "A TypeScript-aware React compiler for configurable compile-time JSX transformations, branded-value auto-rendering, and dependency injection.",
  url: siteUrl,
  repoUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
  author: "Muhamed Ragab",
  locale: "en_US",
  themeColorLight: "#ffffff",
  themeColorDark: "#0a0a0a",
  defaultOgImage: "/og-image.svg",
  keywords: [
    "react",
    "typescript",
    "compiler",
    "jsx transform",
    "dependency injection",
    "branded types",
    "auto-rendering",
    "unplugin",
    "vite",
    "react-render-layer",
  ],
} as const;

export function absoluteUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${siteConfig.url}${normalized}`;
}

export interface SeoMetaInput {
  title?: string;
  description?: string;
  path?: string;
  image?: string;
  type?: "website" | "article";
  noIndex?: boolean;
}

export function createSeoMeta({
  title,
  description = siteConfig.description,
  path = "/",
  image = siteConfig.defaultOgImage,
  type = "website",
  noIndex = false,
}: SeoMetaInput = {}) {
  const fullTitle = title ? `${title} | ${siteConfig.name}` : siteConfig.name;
  const canonical = absoluteUrl(path);
  const ogImage = image.startsWith("http") ? image : absoluteUrl(image);

  const meta: Array<Record<string, string>> = [
    { title: fullTitle },
    { name: "description", content: description },
    { name: "keywords", content: siteConfig.keywords.join(", ") },
    { name: "author", content: siteConfig.author },
    {
      name: "robots",
      content: noIndex ? "noindex, nofollow" : "index, follow, max-image-preview:large",
    },
    { property: "og:site_name", content: siteConfig.name },
    { property: "og:title", content: fullTitle },
    { property: "og:description", content: description },
    { property: "og:type", content: type },
    { property: "og:url", content: canonical },
    { property: "og:locale", content: siteConfig.locale },
    { property: "og:image", content: ogImage },
    { property: "og:image:alt", content: fullTitle },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: fullTitle },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: ogImage },
  ];

  const links: Array<Record<string, string>> = [{ rel: "canonical", href: canonical }];

  return { meta, links };
}

export function createWebsiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        name: siteConfig.name,
        url: siteConfig.url,
        description: siteConfig.description,
        inLanguage: "en",
      },
      {
        "@type": "SoftwareSourceCode",
        name: siteConfig.name,
        description: siteConfig.description,
        url: siteConfig.url,
        codeRepository: siteConfig.repoUrl,
        programmingLanguage: ["TypeScript", "TSX"],
        runtimePlatform: "React 19",
      },
    ],
  };
}

export function createDocJsonLd({
  title,
  description,
  path,
}: {
  title: string;
  description?: string;
  path: string;
}) {
  const url = absoluteUrl(path);
  const segments = path.split("/").filter(Boolean);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        headline: title,
        description: description ?? siteConfig.description,
        url,
        isPartOf: {
          "@type": "WebSite",
          name: siteConfig.name,
          url: siteConfig.url,
        },
        author: {
          "@type": "Person",
          name: siteConfig.author,
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: segments.map((segment, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: segment
            .split("-")
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(" "),
          item: absoluteUrl(`/${segments.slice(0, index + 1).join("/")}`),
        })),
      },
    ],
  };
}
