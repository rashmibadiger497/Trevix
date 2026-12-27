import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Route, Router, Switch } from "wouter";
import { LogoLockup } from "@/components/trevix/Primitives";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

const Landing = lazy(() => import("./pages/Landing"));
const Home = lazy(() => import("./pages/Home"));

function Loading({
  leaving,
  onTransitionEnd,
}: {
  leaving: boolean;
  onTransitionEnd: () => void;
}) {
  const messages = [
    "Syncing telemetry stream...",
    "Hydrating environment baselines...",
    "Building service map...",
  ];
  const [messageIndex, setMessageIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(
      () => setMessageIndex(index => (index + 1) % messages.length),
      2400
    );
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      className={`trevix-loader${leaving ? " trevix-loader--leaving" : ""}`}
      onTransitionEnd={event => {
        if (event.target === event.currentTarget) onTransitionEnd();
      }}
      aria-live="polite"
      aria-busy={!leaving}
    >
      <section className="trevix-loader__card" aria-label="Loading Trevix">
        <div className="trevix-loader__brand-row">
          <LogoLockup />
          <span className="trevix-loader__live"><i /> telemetry link</span>
        </div>
        <div className="trevix-loader__trace-head">
          <span>OTLP / TRACE WATERFALL</span>
          <code>0ms&nbsp;&nbsp; 25ms&nbsp;&nbsp; 50ms</code>
        </div>
        <div className="trevix-loader__waterfall" aria-hidden="true">
          <div className="trevix-loader__row trevix-loader__row--gateway">
            <span>api-gateway</span><div><i /></div>
          </div>
          <div className="trevix-loader__row trevix-loader__row--orders">
            <span>orders-service</span><div><i /></div>
          </div>
          <div className="trevix-loader__row trevix-loader__row--payments">
            <span>payments-db</span><div><i /></div>
          </div>
          <div className="trevix-loader__row trevix-loader__row--error">
            <span>metric exemplar</span><div><i /></div>
          </div>
        </div>
        <div className="trevix-loader__status">
          <span>{messages[messageIndex]}</span>
          <code>trace_id · span_id</code>
        </div>
      </section>
    </div>
  );
}

function RoutesReady({ onReady }: { onReady: () => void }) {
  useEffect(() => onReady(), [onReady]);
  return null;
}

function AppRouter() {
  const [loaderVisible, setLoaderVisible] = useState(true);
  const [loaderLeaving, setLoaderLeaving] = useState(false);
  const appReady = useCallback(() => setLoaderLeaving(true), []);

  return (
    <>
      <Suspense fallback={null}>
        <Router
          base={import.meta.env.BASE_URL.replace(/\/$/, "")}
          hrefs={href => href.replace(/\/{2,}/g, "/")}
        >
          <Switch>
            <Route path="/" component={Landing} />
            <Route path="/overview" component={Home} />
            <Route path="/lab" component={Home} />
            <Route path="/telemetry" component={Home} />
            <Route path="/issues" component={Home} />
            <Route path="/traces" component={Home} />
            <Route path="/recommendations" component={Home} />
            <Route path="/verification" component={Home} />
            <Route path="/projects" component={Home} />
            <Route path="/settings" component={Home} />
            <Route path="/404" component={NotFound} />
            <Route component={NotFound} />
          </Switch>
          <RoutesReady onReady={appReady} />
        </Router>
      </Suspense>
      {loaderVisible && (
        <Loading
          leaving={loaderLeaving}
          onTransitionEnd={() => setLoaderVisible(false)}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <AppRouter />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
