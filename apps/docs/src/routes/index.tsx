import { createFileRoute, Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";
import { BrandMark } from "@/components/logo";
import { baseOptions } from "@/lib/layout.shared";
import { createSeoMeta, siteConfig } from "@/lib/site";

const BEFORE_CODE = `import { raw, type Branded } from "@render-layer/core";
import { inject } from "@render-layer/di";

export function OrderCard({
  total,
  payments = inject(PaymentServiceToken),
  analytics = inject<AnalyticsService>(),
}: {
  total: Branded<number, "Currency">;
  payments?: PaymentService;
  analytics?: AnalyticsService;
}) {
  return (
    <section>
      <p>Total: {total}</p>
      <p>Raw: {raw(total)}</p>
      <button onClick={() => payments.charge(raw(total))}>
        Pay Now
      </button>
    </section>
  );
}`;

const AFTER_CODE = `import { raw } from "@render-layer/core";
import {
  useInject as __rl_useInject,
  AutoRender as __rl_AutoRender,
} from "@render-layer/react";
import { AppButton as __rl_AppButton } from "./AppButton.js";
import { tokenOf as __rl_tokenOf } from "@render-layer/di";

export function OrderCard({
  total,
  payments = __rl_useInject(PaymentServiceToken),
  analytics = __rl_useInject(__rl_tokenOf<AnalyticsService>()),
}) {
  return (
    <section>
      <p>Total: <__rl_AutoRender brand="Currency" value={total} /></p>
      <p>Raw: {raw(total)}</p>
      <__rl_AppButton onClick={() => payments.charge(raw(total))}>
        Pay Now
      </__rl_AppButton>
    </section>
  );
}`;

const capabilities = [
  {
    title: "Branded-Value Auto-Rendering",
    description:
      "Render branded TypeScript values like Currency, Percentage, or ISODate directly in JSX through registered renderers.",
    href: "/docs/guides/branded-values",
  },
  {
    title: "Compile-Time Dependency Injection",
    description:
      "Declare services right in component default parameters using inject(). Override with props in tests with zero boilerplate.",
    href: "/docs/guides/dependency-injection",
  },
  {
    title: "Configurable JSX Transform Rules",
    description:
      "Replace tags, wrap components, transform expressions, and guard against self-recursion from one typed config file.",
    href: "/docs/guides/transform-rules",
  },
];

export const Route = createFileRoute("/")({
  head: () =>
    createSeoMeta({
      description: siteConfig.description,
      path: "/",
    }),
  component: Home,
});

function Home() {
  return (
    <HomeLayout {...baseOptions()}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-6 py-16 md:py-24">
        <section className="mx-auto flex max-w-3xl flex-col items-center text-center gap-6">
          <BrandMark className="h-16 w-auto" />
          <span className="rounded-full border px-3 py-1 text-xs font-medium text-fd-muted-foreground">
            TypeScript 7.1 &middot; React 19 &middot; unplugin
          </span>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl md:text-6xl">
            React Render Layer
          </h1>
          <p className="text-base text-fd-muted-foreground sm:text-lg leading-relaxed">
            A TypeScript-aware React compiler for configurable compile-time JSX transformations,
            branded-value auto-rendering, and dependency injection.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/docs/$"
              params={{ _splat: "" }}
              className="rounded-lg bg-fd-primary px-5 py-2.5 text-sm font-medium text-fd-primary-foreground transition-opacity hover:opacity-90"
            >
              Get Started
            </Link>
            <Link
              to="/docs/$"
              params={{ _splat: "packages/core" }}
              className="rounded-lg border bg-fd-background px-5 py-2.5 text-sm font-medium transition-colors hover:bg-fd-accent"
            >
              Package Reference
            </Link>
          </div>
          <pre
            tabIndex={0}
            aria-label="Install command"
            className="mt-2 rounded-lg border bg-fd-card px-4 py-2.5 text-xs sm:text-sm font-mono text-fd-foreground overflow-x-auto max-w-full"
          >
            <code>bun add @render-layer/core @render-layer/di @render-layer/react</code>
          </pre>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          {capabilities.map((item) => (
            <Link
              key={item.title}
              to="/docs/$"
              params={{ _splat: item.href.replace(/^\/docs\/?/, "") }}
              className="group rounded-xl border bg-fd-card p-6 transition-colors hover:bg-fd-accent/40"
            >
              <h2 className="mb-2 text-base font-semibold group-hover:text-fd-primary transition-colors">
                {item.title}
              </h2>
              <p className="text-sm text-fd-muted-foreground leading-relaxed">{item.description}</p>
            </Link>
          ))}
        </section>

        <section className="flex flex-col gap-4">
          <div className="text-center">
            <h2 className="text-2xl font-semibold tracking-tight">
              Before &amp; After Compilation
            </h2>
            <p className="mt-1 text-sm text-fd-muted-foreground">
              Write clean source code; let the compiler handle rendering, DI wiring, and JSX rules.
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="overflow-hidden rounded-xl border bg-fd-card">
              <div className="border-b px-4 py-2 text-xs font-medium text-fd-muted-foreground">
                Source (OrderCard.tsx)
              </div>
              <pre
                tabIndex={0}
                aria-label="Source code example before compilation"
                className="overflow-x-auto p-4 text-xs leading-relaxed font-mono"
              >
                <code>{BEFORE_CODE}</code>
              </pre>
            </div>
            <div className="overflow-hidden rounded-xl border bg-fd-card">
              <div className="border-b px-4 py-2 text-xs font-medium text-fd-muted-foreground">
                Compiled Output
              </div>
              <pre
                tabIndex={0}
                aria-label="Compiled output example"
                className="overflow-x-auto p-4 text-xs leading-relaxed font-mono"
              >
                <code>{AFTER_CODE}</code>
              </pre>
            </div>
          </div>
        </section>
      </main>
    </HomeLayout>
  );
}
