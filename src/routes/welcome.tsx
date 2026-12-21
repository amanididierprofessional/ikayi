import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
const logo = "/feather-app-icon-transparent-1024.png";
import { cn } from "@/lib/utils";
import { isNativePlatform } from "@/lib/app-mode";

export const Route = createFileRoute("/welcome")({
  head: () => ({
    meta: [
      { title: "Ikayi Yange | Ikayi y'amadeni yawe" },
      {
        name: "description",
        content:
          "Ikayi Yange ni application yubuntu yo gucunga amadeni n'ubwishyu. Ikora nta murandasi.",
      },
      { property: "og:title", content: "Ikayi Yange | Ikayi y'amadeni yawe" },
      { property: "og:locale", content: "rw_RW" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: WelcomePage,
});

function WelcomePage() {
  const navigate = useNavigate();
  const [lang, setLang] = useState<"rw" | "en">("rw");
  const [showInstall, setShowInstall] = useState(false);
  const rw = lang === "rw";

  useEffect(() => {
    if (Capacitor.isNativePlatform() || isNativePlatform()) {
      void navigate({ to: "/", replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    localStorage.setItem("iy-lang", lang);
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <div className="min-h-dvh bg-white text-[#251911]">
      <header className="border-b border-[#e5e5e5]">
        <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-6">
          <Link to="/welcome" className="inline-flex min-h-11 items-center gap-2 font-bold">
            <img src={logo} width="36" height="36" alt="" className="size-9 rounded-md" /> Ikayi Yange
          </Link>
          <nav aria-label={rw ? "Amapaji" : "Site navigation"} className="flex flex-wrap items-center gap-2 sm:gap-5">
            <div className="relative inline-flex h-8 w-[76px] shrink-0 items-center overflow-hidden rounded-full border border-[#e5e5e5] bg-[#f4f4f4] p-0.5" role="group" aria-label={rw ? "Hitamo ururimi" : "Choose language"}>
              <span aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-[#0d0d0d] transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)]", lang === "en" && "translate-x-full")} />
              {(["rw", "en"] as const).map((language) => (
                <button key={language} type="button" onClick={() => setLang(language)} aria-pressed={lang === language} className={cn("relative z-10 h-full min-w-0 flex-1 rounded-full px-0 text-[10px] font-semibold leading-none tracking-wide transition-colors duration-200 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d0d0d]", lang === language ? "text-white" : "text-[#5f6368] hover:text-[#0d0d0d]")}>
                  {language.toUpperCase()}
                </button>
              ))}
            </div>
          </nav>
        </div>
      </header>
      <main>
        <section className={cn("mx-auto grid w-full max-w-6xl gap-6 px-4 py-8 sm:px-6 lg:items-start lg:gap-0", showInstall ? "lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.78fr)]" : "grid-cols-1")}>
          <style>{`@keyframes welcome-panel-in{from{opacity:0;transform:translate3d(22px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}@keyframes welcome-language-in{from{opacity:0;transform:translate3d(0,7px,0)}to{opacity:1;transform:translate3d(0,0,0)}}`}</style>
          <div className={cn("min-w-0 transition-[padding] duration-500 ease-out", showInstall ? "lg:pr-8" : "mx-auto w-full max-w-3xl")}>
            <div key={lang} className={cn("py-2 sm:py-4 [animation:welcome-language-in_280ms_cubic-bezier(.22,1,.36,1)_both]", !showInstall && "text-center")}>
              <h1 className="text-balance text-3xl font-semibold leading-[1.12] tracking-[-0.035em] sm:text-[2.75rem]">
                {rw ? "Ikayi yawe, ubu kuri telefone" : "Your notebook, now on your phone"}
              </h1>
              <p className={cn("mt-3 text-base leading-relaxed text-[#5f6368]", showInstall ? "max-w-lg" : "mx-auto max-w-xl")}>
                {rw
                  ? "Andika kandi ukurikirane abakurimo amadeni n'amadeni yawe kuri telefone yawe."
                  : "Record and keep track of people who owe you money and your debts, right from your phone."}
              </p>
              <div className={cn("mt-5 flex flex-wrap gap-2", !showInstall && "justify-center")}>
                <button type="button" onClick={() => setShowInstall((open) => !open)} aria-expanded={showInstall} aria-controls="welcome-side-panel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#0d0d0d] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#303030] active:scale-[0.98]">
                  {showInstall ? (rw ? "Funga amabwiriza" : "Close instructions") : (rw ? "Uko ushyiramo app" : "How to install")}
                </button>
              </div>
            </div>
            <img src="/checkout-shop.jpg" alt="" width="960" height="640" fetchPriority="high" className={cn("mt-5 block w-full rounded-lg object-cover shadow-sm", showInstall ? "aspect-[2/1]" : "aspect-[16/9]")} />
          </div>
          {showInstall && (
            <aside id="welcome-side-panel" aria-labelledby="welcome-panel-title" className="min-w-0 border-t border-[#e5e5e5] pt-5 [animation:welcome-panel-in_420ms_cubic-bezier(.22,1,.36,1)_both] lg:ml-0 lg:min-h-[520px] lg:border-l lg:border-t-0 lg:pl-4 lg:pr-0 lg:pt-0 lg:translate-x-3">
              <section className="min-h-[480px] rounded-xl border border-[#e5e5e5] bg-white p-5 shadow-[0_2px_12px_rgba(0,0,0,0.025)] sm:p-5">
                <div className="mb-5 flex items-center justify-between gap-3">
                  <h2 id="welcome-panel-title" className="text-2xl font-bold tracking-[-0.035em]">{rw ? "Shyiramo Ikayi Yange" : "Install Ikayi Yange"}</h2>
                  <button type="button" onClick={() => setShowInstall(false)} aria-label={rw ? "Funga amabwiriza" : "Close instructions"} className="grid size-9 shrink-0 place-items-center rounded-full text-[#5f6368] transition-colors hover:bg-[#f4f4f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d0d0d]">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
                  </button>
                </div>
                <p className="text-sm leading-relaxed text-[#5f6368]">{rw ? "Ikayi Yange iracyategurwa kujya kuri Google Play." : "Ikayi Yange is coming to Google Play."}</p>
                <ol className="mt-5 space-y-4 text-sm leading-relaxed">
                  <li className="flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#1d9bf0] text-xs font-bold text-white">1</span><span className="pt-1">{rw ? "Fungura Google Play Store." : "Open Google Play Store."}</span></li>
                  <li className="flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#ff5a5f] text-xs font-bold text-white">2</span><span className="pt-1">{rw ? "Shakisha Ikayi Yange." : "Search for Ikayi Yange."}</span></li>
                  <li className="flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#58cc02] text-xs font-bold text-[#173500]">3</span><span className="pt-1">{rw ? "Nimara kuboneka, kanda Install, hanyuma Open." : "Once it’s listed, tap Install, then Open."}</span></li>
                </ol>
              </section>
            </aside>
          )}
        </section>
      </main>
      <footer className="bg-[#0d0d0d] text-white">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-center gap-8 px-5 py-9 sm:flex-row sm:gap-20 sm:px-6">
          <Link to="/welcome" className="inline-flex w-fit flex-col items-center gap-2 font-bold" aria-label="Ikayi Yange home">
            <img src={logo} width="44" height="44" alt="" className="size-11 rounded-md object-contain" />
            <span className="text-base">Ikayi Yange</span>
          </Link>
          <nav aria-label={rw ? "Aho wahera" : "Footer links"} className="flex flex-col items-center gap-3 text-center text-sm sm:items-start sm:text-left">
            <a href="/privacy.html" className="min-h-8 font-medium text-[#d4d4d4] underline-offset-4 hover:text-white hover:underline">{rw ? "Umutekano w'amakuru" : "Privacy policy"}</a>
            <a href="https://wa.me/250796919900" className="min-h-8 font-medium text-[#f1ddcc] underline-offset-4 hover:text-white hover:underline">{rw ? "Ubufasha kuri WhatsApp" : "Help on WhatsApp"}</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
