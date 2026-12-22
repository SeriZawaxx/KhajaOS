import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

// Support pretty guest links: /menu/{slug} (optionally ?table=…&branch=…&type=…)
const menuMatch = /^\/menu\/([^/]+)\/?$/.exec(window.location.pathname);
if (menuMatch) {
  const params = new URLSearchParams(window.location.search);
  params.set("menu", decodeURIComponent(menuMatch[1] ?? ""));
  window.history.replaceState(null, "", `/?${params.toString()}`);
}

const queryClient = new QueryClient();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
