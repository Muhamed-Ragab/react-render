import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createContainer, tokenOf } from "@render-layer/di";
import { DIProvider, RenderProvider, SafeTime } from "@render-layer/react";
import { App, PaymentServiceToken, type AnalyticsService, type PaymentService } from "./App.js";

const container = createContainer({ name: "vite-spa-root" });

container.bind<PaymentService>(PaymentServiceToken, {
  useValue: {
    charge(amount) {
      alert(`Charged $${amount.toFixed(2)}`);
    },
  },
});

container.bind<AnalyticsService>(tokenOf<AnalyticsService>(), {
  useValue: {
    track(event) {
      console.info("[analytics]", event);
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DIProvider container={container} name="AppRoot">
      <RenderProvider
        renderers={{
          Currency: (value) => <strong>${value.toFixed(2)}</strong>,
          Percentage: (value) => <span>{(value * 100).toFixed(1)}%</span>,
          ISODate: (value) => <SafeTime value={value} timeZone="UTC" />,
        }}
      >
        <App />
      </RenderProvider>
    </DIProvider>
  </StrictMode>,
);
