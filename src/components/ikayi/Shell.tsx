import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { BookUser, HandCoins, Settings2, Wifi, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { isLoggedIn } from "@/lib/auth";
import { enterAppMode, isAppMode } from "@/lib/app-mode";
import { AuthCard } from "./AuthCard";
import { useConnectivity } from "@/hooks/use-connectivity";
import logo from "@/assets/ikayi-logo.png";

/**
 * App chrome: header + content + clean white bottom tab bar.
 * Layout matches lovable-sync / Stoke Yange — do not rename bottom-nav class.
 */
export function Shell({ children }: { children: ReactNode }) {
  const { lang, setLang, t } = useI18n();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const online = useConnectivity();
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const isLanding =
    path === "/welcome" ||
    path.startsWith("/welcome/") ||
    path === "/install-android" ||
    path.startsWith("/install-android/");

  useEffect(() => {
    if (isAppMode()) enterAppMode();
  }, []);

  useEffect(() => {
    let cancelled = false;
    void isLoggedIn()
      .then((ok) => {
        if (!cancelled) {
          setAuthed(ok || sessionStorage.getItem("ikayi-device-mode") === "1");
          setChecking(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAuthed(sessionStorage.getItem("ikayi-device-mode") === "1");
          setChecking(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onAuthed = useCallback(() => {
    setAuthed(true);
  }, []);
  const onOffline = useCallback(() => {
    sessionStorage.setItem("ikayi-device-mode", "1");
    setAuthed(true);
  }, []);

  const tabs = [
    { to: "/" as const, label: t("owesMe"), icon: BookUser },
    { to: "/i-owe" as const, label: t("iOwe"), icon: HandCoins },
    { to: "/settings" as const, label: t("settings"), icon: Settings2 },
  ];

  if (isLanding) {
    return <>{children}</>;
  }

  if (checking) {
    return (
      <div className="ikayi-startup">
        <div className="ikayi-startup-content">
          <img src={logo} alt="" className="ikayi-startup-logo" />
          <h1 className="ikayi-startup-title">Ikayi Yange</h1>
          <p className="ikayi-startup-description">
            {lang === "rw" ? "Tegereza gato…" : "Getting things ready…"}
          </p>
          <div className="ikayi-startup-track" role="progressbar" aria-label={lang === "rw" ? "Gutegura porogaramu" : "Loading Ikayi"}>
            <span className="is-loading" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="flex min-w-0 items-center gap-3">
          <img src={logo} alt="" className="size-11 shrink-0 rounded-xl" />
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold leading-tight">Ikayi Yange</h1>
            <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
              {online ? (
                <Wifi className="size-3 shrink-0 text-emerald-600" />
              ) : (
                <WifiOff className="size-3 shrink-0" />
              )}
              <span className="truncate">
                {online
                  ? lang === "rw"
                    ? "Online"
                    : "Online"
                  : lang === "rw"
                    ? "Nta murandasi"
                    : "Offline"}
              </span>
            </p>
          </div>
        </div>
        <div className="flex h-9 shrink-0 items-center rounded-full border bg-card p-0.5 shadow-sm" role="group" aria-label="Toggle language">
          <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")} className={`h-full min-w-[38px] rounded-full px-2.5 text-[11px] font-bold transition-colors ${lang === "en" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>EN</button>
          <button type="button" aria-pressed={lang === "rw"} onClick={() => setLang("rw")} className={`h-full min-w-[38px] rounded-full px-2.5 text-[11px] font-bold transition-colors ${lang === "rw" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>RW</button>
        </div>
      </header>

      <main className="px-4 pb-40 pt-3">{authed ? children : null}</main>

      <nav className="bottom-nav" aria-label={lang === "rw" ? "Paji" : "Main navigation"}>
        <span
          className="bottom-nav-indicator"
          aria-hidden="true"
          style={{ transform: `translateX(${tabs.findIndex(({ to }) => (to === "/" ? path === "/" : path.startsWith(to))) * 100}%)` }}
        />
        {tabs.map(({ to, label, icon: Icon }) => {
          const active = to === "/" ? path === "/" : path.startsWith(to);
          return (
            <Link
              key={to}
              to={to}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={`bottom-nav-link ${active ? "is-active" : ""}`}
            >
              <Icon className={`size-5 shrink-0 ${active ? "stroke-[2.25]" : ""}`} />
              <span className="truncate leading-none">{label}</span>
            </Link>
          );
        })}
      </nav>

      {!authed && <AuthCard onAuthed={onAuthed} onOffline={onOffline} />}


    </div>
  );
}
