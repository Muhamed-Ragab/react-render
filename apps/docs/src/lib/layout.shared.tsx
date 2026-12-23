import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { appName, gitConfig } from "./shared";
import { siteConfig } from "./site";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="inline-flex items-center gap-2 font-semibold">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 64 64"
            className="size-5 shrink-0"
            aria-hidden="true"
          >
            <rect width="64" height="64" rx="14" fill={siteConfig.themeColorDark} />
            <path
              d="M20 18h14c7.732 0 14 5.373 14 12s-6.268 12-14 12h-5l12 10H31L20 42V18Z"
              className="fill-fd-primary"
            />
            <rect x="20" y="18" width="8" height="28" rx="2" fill={siteConfig.themeColorLight} />
          </svg>
          <span>{appName}</span>
        </span>
      ),
    },
    links: [
      {
        text: "Docs",
        url: "/docs",
      },
      {
        text: "Packages",
        url: "/docs/packages/core",
      },
      {
        text: "Benchmarks",
        url: "/docs/architecture/benchmarks",
      },
    ],
    githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
  };
}
