import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/credit-db";
import { useI18n } from "@/lib/i18n";

const GUIDE_SEEN = "ikayi-guide-seen";
const steps = [
  { route: "/", target: "customers", rw: ["Abandimo amadeni", "Reba abantu bagufitiye amadeni."], en: ["Who owes you", "See the people who owe you money."] },
  { route: "/i-owe", target: "suppliers", rw: ["Abo ndimo amadeni", "Andika amadeni ufitiye abandi."], en: ["Who you owe", "Track the money you owe others."] },
  { route: "/settings", target: "settings", rw: ["Igenamiterere", "Hindura ururimi n'igenamiterere rya porogaramu."], en: ["Settings", "Change your language and manage your app settings."] },
  { route: "/", target: "add-person", rw: ["Ongeraho umuntu", "Kanda hano wandike umuntu n'ideni rye."], en: ["Add a person", "Start by adding a person and their debt."] },
] as const;

type Spotlight = { left: number; top: number; width: number; height: number };

export function AndroidOnboarding({ children }: { children: ReactNode }) {
  const { lang } = useI18n();
  const navigate = useNavigate();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const logo = useRef<HTMLImageElement>(null);
  const instructions = useRef<HTMLElement>(null);
  const [intro, setIntro] = useState<"show" | "leave" | "done">("show");
  const [step, setStep] = useState<number | null>(null);
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);
  const active = step === null ? undefined : steps[step];

  useEffect(() => {
    if (intro === "done") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const elapsed = logo.current?.getAnimations?.()[0]?.currentTime;
    const remaining = 1600 - (typeof elapsed === "number" ? elapsed : 0);
    const timer = window.setTimeout(
      () => setIntro(intro === "show" ? "leave" : "done"),
      reduced ? 0 : intro === "show" ? Math.max(0, remaining) : 680,
    );
    return () => window.clearTimeout(timer);
  }, [intro]);

  useEffect(() => {
    if (intro !== "done" || path !== "/") return;
    let cancelled = false;
    async function checkFirstRun() {
      if (localStorage.getItem(GUIDE_SEEN) || await db.parties.count()) return;
      if (!cancelled) setStep((current) => current ?? 0);
    }
    void checkFirstRun().catch(console.error);
    return () => { cancelled = true; };
  }, [intro, path]);

  useEffect(() => {
    if (!active || path !== active.route) return;
    const selector = '[data-guide-target="' + active.target + '"]';
    let frame = 0;
    const measure = () => {
      const target = document.querySelector(selector);
      if (!target) {
        frame = window.requestAnimationFrame(measure);
        return;
      }
      const { left, top, width, height } = target.getBoundingClientRect();
      setSpotlight({ left: left - 4, top: top - 4, width: width + 8, height: height + 8 });
    };
    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    const target = document.querySelector(selector);
    if (target) observer.observe(target);
    schedule();
    instructions.current?.focus({ preventScroll: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [active, path]);

  function finishGuide() {
    try {
      localStorage.setItem(GUIDE_SEEN, "1");
    } catch {
      // The tour can still close if storage is unavailable.
    }
    setStep(null);
    setSpotlight(null);
  }

  function advance() {
    if (step === null) return;
    const next = steps[step + 1];
    if (!next) {
      finishGuide();
      return;
    }
    setStep(step + 1);
    if (path !== next.route) void navigate({ to: next.route });
  }

  return (
    <>
      <div className="ikayi-native-interface" inert={intro !== "done" || Boolean(active)}>{children}</div>
      {intro !== "done" && (
        <div className="ikayi-android-intro" data-leaving={intro === "leave" || undefined} aria-hidden="true">
          <img ref={logo} src="/feather-app-icon-192.png" alt="" width="88" height="88" />
          <h1>Ikayi Yange</h1>
          <p>Bika amadeni n'inguzanyo bitakugoye</p>
          <div className="ikayi-startup-track"><span className="is-loading" /></div>
        </div>
      )}
      {active && (
        <>
          <div className="ikayi-tour-scrim" aria-hidden="true">
            {spotlight && <div className="ikayi-tour-spotlight" style={spotlight} />}
          </div>
          <aside className="ikayi-guide-panel" ref={instructions} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="ikayi-guide-title" onKeyDown={(event) => { if (event.key === "Escape") finishGuide(); }}>
            <h2 id="ikayi-guide-title" className="font-semibold">{active[lang][0]}</h2>
            <p className="mt-1 text-sm">{active[lang][1]}</p>
            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={finishGuide}>{lang === "rw" ? "Simbuka" : "Skip"}</Button>
              <Button type="button" onClick={advance}>
                {step === steps.length - 1 ? (lang === "rw" ? "Tangira" : "Get started") : (lang === "rw" ? "Komeza" : "Next")}
              </Button>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
