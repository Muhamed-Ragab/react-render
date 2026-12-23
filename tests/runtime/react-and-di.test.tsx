// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { brandAs, createToken, raw } from "../../packages/core/src/index.js";
import {
  CircularDependencyError,
  createContainer,
  inject,
  MissingProviderError,
  resolveFromOptionalContainer,
  tokenOf,
  UncompiledMacroError,
} from "../../packages/di/src/index.js";
import {
  AutoRender,
  DIProvider,
  RenderProvider,
  SafeTime,
  useDIContainerOptional,
  useInject,
} from "../../packages/react/src/index.js";

describe("RenderProvider, AutoRender, and SafeTime", () => {
  it("defaults fallbackEmpty to null and allows nested renderer overrides", () => {
    const { container } = render(
      <RenderProvider
        renderers={{
          Currency: (v) => `$${v.toFixed(2)}`,
        }}
      >
        <span data-testid="empty">
          <AutoRender brand="Currency" value={null} />
        </span>
        <span data-testid="price">
          <AutoRender brand="Currency" value={brandAs<"Currency">(42.5)} />
        </span>
        <RenderProvider
          fallbackEmpty="—"
          renderers={{
            Currency: (v) => `€${v.toFixed(2)}`,
          }}
        >
          <span data-testid="nested-empty">
            <AutoRender brand="Currency" value={undefined} />
          </span>
          <span data-testid="nested-price">
            <AutoRender brand="Currency" value={brandAs<"Currency">(10)} />
          </span>
        </RenderProvider>
      </RenderProvider>,
    );

    expect(screen.getByTestId("empty").textContent).toBe("");
    expect(screen.getByTestId("price").textContent).toBe("$42.50");
    expect(screen.getByTestId("nested-empty").textContent).toBe("—");
    expect(screen.getByTestId("nested-price").textContent).toBe("€10.00");
    expect(raw(brandAs<"Currency">(9))).toBe(9);
    expect(container).toBeTruthy();
  });

  it("renders SafeTime deterministically in UTC for SSR hydration safety", () => {
    const iso = "2026-06-15T23:30:00.000Z";
    const ssrHtml = renderToString(<SafeTime value={iso} timeZone="UTC" />);
    expect(ssrHtml).toContain(`dateTime="${iso}"`);
    expect(ssrHtml).toContain("Jun 15, 2026");
  });
});

describe("DIContainer, scopes, guards, and React integration", () => {
  it("throws UncompiledMacroError for uncompiled inject() and tokenOf() stubs", () => {
    expect(() => inject()).toThrow(UncompiledMacroError);
    expect(() => tokenOf()).toThrow(UncompiledMacroError);
  });

  it("supports singleton, scoped, and transient lifetimes plus disposal", async () => {
    const singletonToken = createToken<{ id: number }>("Singleton");
    const scopedToken = createToken<{ id: number }>("Scoped");
    const transientToken = createToken<{ id: number }>("Transient");

    let nextId = 1;
    const disposed: string[] = [];

    const root = createContainer({ name: "root" });
    root.bind(singletonToken, {
      useFactory: () => {
        const inst = { id: nextId++, dispose: () => disposed.push("singleton") };
        return inst;
      },
      scope: "singleton",
    });
    root.bind(scopedToken, {
      useFactory: () => {
        const inst = { id: nextId++, dispose: () => disposed.push(`scoped-${inst.id}`) };
        return inst;
      },
      scope: "scoped",
    });
    root.bind(transientToken, {
      useFactory: () => ({ id: nextId++ }),
      scope: "transient",
    });

    const scopeA = root.createScope("req-A");
    const scopeB = root.createScope("req-B");

    expect(scopeA.resolve(singletonToken)).toBe(scopeB.resolve(singletonToken));
    expect(scopeA.resolve(scopedToken)).toBe(scopeA.resolve(scopedToken));
    expect(scopeA.resolve(scopedToken)).not.toBe(scopeB.resolve(scopedToken));
    expect(scopeA.resolve(transientToken)).not.toBe(scopeA.resolve(transientToken));

    await scopeA.dispose();
    expect(disposed).toEqual([`scoped-${scopeB.resolve(scopedToken).id - 1}`]);
    await scopeB.dispose();
    await root.dispose();
    expect(disposed).toContain("singleton");
  });

  it("reports circular dependency chain cleanly", () => {
    const A = createToken<unknown>("A");
    const B = createToken<unknown>("B");
    const C = createToken<unknown>("C");

    const c = createContainer({ name: "cycle-test" });
    c.bind(A, { useFactory: (s) => s.resolve(B) });
    c.bind(B, { useFactory: (s) => s.resolve(C) });
    c.bind(C, { useFactory: (s) => s.resolve(A) });

    try {
      c.resolve(A);
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(CircularDependencyError);
      expect((err as CircularDependencyError).cycle).toEqual(["A", "B", "C", "A"]);
      expect((err as Error).message).toContain("A -> B -> C -> A");
    }
  });

  it("warns on transient resolution during React render", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const T = createToken<{ v: number }>("TransientService");
    const c = createContainer({ transientInRender: "warn" });
    c.bind(T, { useFactory: () => ({ v: Math.random() }), scope: "transient" });

    function Comp() {
      const svc = useInject(T);
      return <span>{svc.v}</span>;
    }

    render(
      <DIProvider container={c} name="AppProvider">
        <Comp />
      </DIProvider>,
    );

    expect(warnSpy).toHaveBeenCalledOnce();
    expect(warnSpy.mock.calls[0]?.[0]).toContain("transient binding");
    warnSpy.mockRestore();
  });

  it("allows unit testing compiled-shape components with mock props without <DIProvider>", () => {
    const LoggerToken = createToken<{ label: string }>("Logger");

    function Greeting(props: { logger?: { label: string } }) {
      const container = useDIContainerOptional();
      const { logger = resolveFromOptionalContainer(container, LoggerToken) } = props;
      return <span data-testid="greeting">{logger.label}</span>;
    }

    // Explicit prop bypasses container lookup completely
    render(<Greeting logger={{ label: "mock-logger" }} />);
    expect(screen.getByTestId("greeting").textContent).toBe("mock-logger");

    // Without provider or prop, throws MissingProviderError
    expect(() => renderToString(<Greeting />)).toThrow(MissingProviderError);
  });

  it("isolates concurrent SSR request containers", () => {
    const RequestIdToken = createToken<string>("RequestId");

    function Banner() {
      return <span>{useInject(RequestIdToken)}</span>;
    }

    const req1 = createContainer({ name: "req-1" }).bind(RequestIdToken, { useValue: "REQ-1" });
    const req2 = createContainer({ name: "req-2" }).bind(RequestIdToken, { useValue: "REQ-2" });

    const html1 = renderToString(
      <DIProvider container={req1}>
        <Banner />
      </DIProvider>,
    );
    const html2 = renderToString(
      <DIProvider container={req2}>
        <Banner />
      </DIProvider>,
    );

    expect(html1).toContain("REQ-1");
    expect(html2).toContain("REQ-2");
  });
});
