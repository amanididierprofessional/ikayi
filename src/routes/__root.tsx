import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Pencil } from "lucide-react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { I18nProvider } from "@/lib/i18n";
import { Toaster } from "@/components/ui/sonner";
import { maybeSendUsage, trackAppOpen, trackPageView } from "@/lib/usage";
import { fullSync } from "@/lib/sync";
import { Shell } from "@/components/ikayi/Shell";
import { isAppMode } from "@/lib/app-mode";
import { isRecoveryUrl } from "@/lib/auth";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <Pencil className="mx-auto mb-8 size-20 text-primary" aria-hidden="true" />
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Mutwihanganire, hari ibitagenze neza</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            onClick={(event) => {
              if (window.history.state?.__TSR_index > 0) {
                event.preventDefault();
                window.history.back();
              }
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Subira inyuma
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error }: ErrorComponentProps) {
  console.error(error);
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              // Resetting the boundary alone repeats deterministic render errors.
              // A full reload also recovers stale client bundles after deployment.
              window.location.reload();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Ikayi Yange — Ikayi y'amadeni" },
      { name: "description", content: "Ikayi Yange: amadeni n'ubwishyu bwawe." },
      { name: "author", content: "Ikayi Yange" },
      { property: "og:title", content: "Ikayi Yange — Ikayi y'amadeni" },
      { property: "og:description", content: "Ikayi Yange: amadeni n'ubwishyu bwawe." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      ...(import.meta.env["VITE_NATIVE"] === "1"
        ? []
        : [{
            rel: "stylesheet",
            href: "https://fonts.googleapis.com/css2?family=Outfit:wght@400..800&display=swap",
          }]),
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="rw">
      <head>
        <HeadContent />
        <style
          dangerouslySetInnerHTML={{
            __html: `html,body{margin:0;min-height:100%;background:${import.meta.env["VITE_NATIVE"] === "1" ? "#D75A1B" : "#FAF8F5"}}`,
          }}
        />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const path = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await trackPageView(path);
      if (!cancelled) await maybeSendUsage();
    })();
    return () => {
      cancelled = true;
    };
  }, [path]);

  useEffect(() => {
    const send = async () => {
      await trackAppOpen();
      await maybeSendUsage();
      if (localStorage.getItem("ikayi-sync-mode") === "auto" && navigator.onLine) {
        await fullSync();
      }
    };
    const t = window.setTimeout(() => void send(), 400);
    const onOnline = () => void send();
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        {(path === "/" || path === "/i-owe" || path === "/settings") && (isAppMode() || isRecoveryUrl()) ? (
          <Shell><Outlet /></Shell>
        ) : <Outlet />}
        <Toaster />
      </I18nProvider>
    </QueryClientProvider>
  );
}
