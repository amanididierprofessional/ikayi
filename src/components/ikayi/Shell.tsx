import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { BookUser, HandCoins, Settings2, Wifi, WifiOff } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useConnectivity } from "@/hooks/use-connectivity";

const logo = "/feather-app-icon-192.png";

export function Shell({ children }: { children: ReactNode }) {
  const { lang, setLang, t } = useI18n();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const online = useConnectivity();

  const tabs = [
    { to: "/" as const, label: t("owesMe"), icon: BookUser },
    { to: "/i-owe" as const, label: t("iOwe"), icon: HandCoins },
    { to: "/settings" as const, label: t("settings"), icon: Settings2 },
  ];

  const activeIndex = tabs.findIndex(({ to }) => path === to);
  const previousIndex = useRef(activeIndex);
  const navRef = useRef<HTMLElement | null>(null);
  const linkRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const [indicator, setIndicator] = useState({ left: 0, width: 0 });
  const [indicatorMoving, setIndicatorMoving] = useState(false);
  const slide = useMemo(() => {
    if (activeIndex < 0 || previousIndex.current === activeIndex) return undefined;
    return activeIndex > previousIndex.current ? "forward" : "backward";
  }, [activeIndex]);
  useEffect(() => {
    previousIndex.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    if (activeIndex < 0) return;
    setIndicatorMoving(true);
    const timeout = window.setTimeout(() => setIndicatorMoving(false), 420);
    return () => window.clearTimeout(timeout);
  }, [activeIndex]);

  useLayoutEffect(() => {
    const nav = navRef.current;
    const link = linkRefs.current[activeIndex];
    const content = link?.querySelector<HTMLElement>(".bottom-nav-link-content");
    if (!nav || !link || !content || activeIndex < 0) return;

    const updateIndicator = () => {
      const navRect = nav.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      const contentWidth = content.getBoundingClientRect().width;
      const width = import.meta.env["VITE_NATIVE"] === "1"
        ? linkRect.width
        : Math.min(contentWidth + 20, linkRect.width - 12);
      setIndicator({
        left: linkRect.left - navRect.left + (linkRect.width - width) / 2,
        width,
      });
    };

    updateIndicator();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateIndicator) : null;
    observer?.observe(nav);
    observer?.observe(link);
    observer?.observe(content);
    window.addEventListener("resize", updateIndicator);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateIndicator);
    };
  }, [activeIndex, lang]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="flex min-w-0 items-center gap-3">
          <img src={logo} alt="" width="44" height="44" loading="eager" decoding="async" fetchPriority="high" className="size-11 shrink-0 rounded-xl" />
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold leading-tight">Ikayi Yange</h1>
            <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
              {online ? <Wifi className="size-3 shrink-0 text-emerald-600" /> : <WifiOff className="size-3 shrink-0" />}
              <span className="truncate">{online ? "Online" : lang === "rw" ? "Nta murandasi" : "Offline"}</span>
            </p>
          </div>
        </div>
        <div className="flex h-9 shrink-0 items-center rounded-full border bg-card p-0.5 shadow-sm" role="group" aria-label="Toggle language">
          <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")} className={`h-full min-w-[38px] rounded-full px-2.5 text-[11px] font-bold transition-colors ${lang === "en" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>EN</button>
          <button type="button" aria-pressed={lang === "rw"} onClick={() => setLang("rw")} className={`h-full min-w-[38px] rounded-full px-2.5 text-[11px] font-bold transition-colors ${lang === "rw" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>RW</button>
        </div>
      </header>
      <main className="ikayi-tab-page px-4 pb-40 pt-3" key={path} data-slide={slide}>{children}</main>
      <nav ref={navRef} className="bottom-nav" aria-label={lang === "rw" ? "Paji" : "Main navigation"}>
        <span className={`bottom-nav-indicator ${indicatorMoving ? "is-moving" : ""}`} aria-hidden="true" style={indicator} />
        {tabs.map(({ to, label, icon: Icon }, index) => {
          const active = to === "/" ? path === "/" : path.startsWith(to);
          return <Link ref={(node) => { linkRefs.current[index] = node; }} key={to} to={to} data-guide-target={to === "/" ? "customers" : to === "/i-owe" ? "suppliers" : "settings"} aria-label={label} aria-current={active ? "page" : undefined} className={`bottom-nav-link ${active ? "is-active" : ""}`}><span className="bottom-nav-link-content"><Icon className={`size-5 shrink-0 ${active ? "stroke-[2.25]" : ""}`} /><span className="truncate leading-none">{label}</span></span></Link>;
        })}
      </nav>
    </div>
  );
}
