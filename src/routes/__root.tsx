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

import { Shell } from "@/components/ikayi/Shell";
import { AndroidOnboarding } from "@/components/ikayi/AndroidOnboarding";
import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { I18nProvider } from "@/lib/i18n";
import { Toaster } from "@/components/ui/sonner";
import { maybeSendUsage, trackAppOpen, trackPageView } from "@/lib/usage";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link to="/" className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
            Go home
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
          <button onClick={() => window.location.reload()} className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
            Try again
          </button>
          <a href="/" className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent">
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

const nativeBuild = import.meta.env["VITE_NATIVE"] === "1";
const systemThemeBoot = `(function(){try{var dark=${nativeBuild}?localStorage.getItem('ikayi-appearance')==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',!!dark);document.documentElement.style.colorScheme=dark?'dark':'light';}catch(e){}})();`;

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "color-scheme", content: "light dark" },
      { name: "theme-color", content: "#ffffff" },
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
      { rel: "icon", href: "/feather-app-icon-192.png", type: "image/png", sizes: "192x192" },
      { rel: "apple-touch-icon", href: "/feather-app-store-icon-1024.png" },
      
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="rw" suppressHydrationWarning style={nativeBuild ? { backgroundColor: "#D75A1B" } : undefined}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: systemThemeBoot }} />
        <style dangerouslySetInnerHTML={{ __html: `html,body{margin:0;min-height:100%;background:var(--background);color:var(--foreground)}${nativeBuild ? "body:has(.ikayi-android-intro:not([data-leaving])){background:#d75a1b}html:has(.ikayi-native-interface):not(:has(.ikayi-android-intro:not([data-leaving]))){background-color:var(--background)!important}" : ""}` }} />
        <HeadContent />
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
    if (nativeBuild) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const dark = media.matches;
      document.documentElement.classList.toggle("dark", dark);
      document.documentElement.style.colorScheme = dark ? "dark" : "light";
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#101010" : "#ffffff");
    };
    applyTheme();
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, []);

  // Keep a guarded native history entry so Android's system Back button
  // returns through app navigation instead of closing the WebView at the root.
  useEffect(() => {
    if (!nativeBuild) return;

    const current = (window.history.state && typeof window.history.state === "object")
      ? window.history.state as Record<string, unknown>
      : {};
    window.history.replaceState({ ...current, ikayiRootEntry: true }, "", window.location.href);
    window.history.pushState({ ...current, ikayiBackGuard: true }, "", window.location.href);

    const restoreRootGuard = () => {
      const state = window.history.state as Record<string, unknown> | null;
      if (state?.ikayiRootEntry) {
        window.history.pushState({ ...state, ikayiBackGuard: true }, "", window.location.href);
      }
    };

    window.addEventListener("popstate", restoreRootGuard);
    return () => window.removeEventListener("popstate", restoreRootGuard);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await trackPageView(path);
      if (!cancelled) await maybeSendUsage();
    })();
    return () => { cancelled = true; };
  }, [path]);

  useEffect(() => {
    const send = () => void trackAppOpen().then(() => maybeSendUsage()).catch(console.error);
    const t = window.setTimeout(send, 400);
    const onOnline = () => {
      send();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  const ledgerTab = path === "/" || path === "/i-owe" || path === "/settings";

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        {nativeBuild ? (
          <AndroidOnboarding>
            {ledgerTab ? <Shell><Outlet /></Shell> : <Outlet />}
          </AndroidOnboarding>
        ) : <Outlet />}
        <Toaster />
      </I18nProvider>
    </QueryClientProvider>
  );
}
