import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { lazy, Suspense } from "react";
import { Route, Router, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
const Landing = lazy(() => import("./pages/Landing"));
const Home = lazy(() => import("./pages/Home"));

function Loading() {
  return <div className="min-h-screen bg-[#07111f] flex items-center justify-center text-slate-300"><div className="rounded-xl border border-slate-700/60 bg-slate-900/60 px-5 py-4 text-sm shadow-xl">Loading Trevix telemetry…</div></div>;
}

function AppRouter() {
  return <Suspense fallback={<Loading />}><Router
    base={import.meta.env.BASE_URL.replace(/\/$/, "")}
    hrefs={href => href.replace(/\/{2,}/g, "/")}
  ><Switch>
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
  </Switch></Router></Suspense>;
}

export default function App() {
  return <ErrorBoundary>
    <ThemeProvider defaultTheme="light">
      <TooltipProvider>
        <Toaster />
        <AppRouter />
      </TooltipProvider>
    </ThemeProvider>
  </ErrorBoundary>;
}
