import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { useEffect, useRef, useState } from "react";
import { Smartphone } from "lucide-react";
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
    <div className="min-h-dvh bg-[#faf8f4] text-[#251911]">
      <header className="border-b border-[#d5c7bb]">
        <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-6">
          <Link to="/welcome" className="inline-flex min-h-11 items-center gap-2 font-bold">
            <img src={logo} width="36" height="36" alt="" className="size-9 rounded-md" /> Ikayi Yange
          </Link>
          <nav aria-label={rw ? "Amapaji" : "Site navigation"} className="flex flex-wrap items-center gap-2 sm:gap-5">
            
            <div className="inline-flex items-center gap-1 rounded-full border border-[#d5c7bb] bg-[#f0e9e1] p-1 shadow-sm" role="group" aria-label={rw ? "Hitamo ururimi" : "Choose language"}>
              {(["rw", "en"] as const).map((language) => (
                <button key={language} type="button" onClick={() => setLang(language)} aria-pressed={lang === language} className={cn("min-h-9 min-w-12 rounded-full px-3 text-xs font-extrabold tracking-wide transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#af3c12]", lang === language ? "bg-[#af3c12] text-white shadow-sm" : "text-[#5d4d43] hover:bg-white")}>
                  {language.toUpperCase()}
                </button>
              ))}
            </div>
          </nav>
        </div>
      </header>
      <main>
        <section className={cn("grid w-full gap-4 px-3 py-8 sm:px-5 lg:items-start lg:gap-5", showInstall ? "lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]" : "grid-cols-1")}>
          <style>{`@keyframes welcome-panel-in{from{opacity:0;transform:translateX(28px)}to{opacity:1;transform:translateX(0)}}`}</style>
          <div className={cn("min-w-0 rounded-sm border border-[#ded4ca] bg-white transition-[max-width] duration-300", showInstall ? "w-full" : "mx-auto w-full max-w-3xl")}>
            <div className={cn("p-5 sm:p-8", !showInstall && "text-center")}>
              <h1 className="text-balance text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
                {rw ? "Ikayi y’amadeni yawe, kuri telefone" : "Your credit book, on your phone"}
              </h1>
              <p className={cn("mt-3 text-base leading-relaxed text-[#5d4d43]", showInstall ? "max-w-lg" : "mx-auto max-w-xl")}>
                {rw ? "Andika kandi ukurikirane amadeni y’iduka ryawe, n’igihe udafite murandasi." : "Record and track your shop’s debts, even when you’re offline."}
              </p>
              <div className={cn("mt-5 flex flex-wrap gap-2", !showInstall && "justify-center")}>
                <button type="button" onClick={() => setShowInstall((open) => !open)} aria-expanded={showInstall} aria-controls="welcome-side-panel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-sm bg-[#af3c12] px-4 py-2 text-sm font-bold text-white hover:bg-[#89300f]">
                  <Smartphone className="size-4" aria-hidden="true" /> {showInstall ? (rw ? "Funga amabwiriza" : "Close instructions") : (rw ? "Uko ushyiramo app" : "How to install")}
                </button>
              </div>
            </div>
            <img src="/checkout-shop.jpg" alt="" width="960" height="640" fetchPriority="high" className={cn("w-full object-cover", showInstall ? "aspect-[2/1]" : "aspect-[16/9]")} />
          </div>
          {showInstall && (
            <section id="welcome-side-panel" aria-labelledby="welcome-panel-title" className="min-w-0 rounded-sm border border-[#ded4ca] bg-white p-4 sm:p-5 [animation:welcome-panel-in_320ms_cubic-bezier(.2,.8,.2,1)_both]">
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-[#ded4ca] pb-3">
                <h2 id="welcome-panel-title" className="text-xl font-bold">
                  {rw ? "Shyiramo kuri Google Play" : "Install from Google Play"}
                </h2>
                <button type="button" onClick={() => setShowInstall(false)} aria-label={rw ? "Funga amabwiriza" : "Close instructions"} className="grid size-9 shrink-0 place-items-center rounded-full text-lg text-[#5d4d43] hover:bg-[#f0e9e1]">×</button>
              </div>
              <p className="text-sm text-[#5d4d43]">{rw ? "Ikayi Yange iracyategurwa kujya kuri Google Play." : "Ikayi Yange is coming to Google Play."}</p>
              <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-relaxed">
                <li>{rw ? "Fungura Google Play Store." : "Open Google Play Store."}</li>
                <li>{rw ? "Shakisha Ikayi Yange." : "Search for Ikayi Yange."}</li>
                <li>{rw ? "Nimara kuboneka, kanda Install, hanyuma Open." : "Once it’s listed, tap Install, then Open."}</li>
              </ol>
            </section>
          )}
        </section>
      </main>
      <footer className="bg-[#302117] text-[#fff8ee]">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-center gap-8 px-5 py-9 sm:flex-row sm:gap-20 sm:px-6">
          <Link to="/welcome" className="inline-flex w-fit flex-col items-center gap-2 font-bold" aria-label="Ikayi Yange home">
            <img src={logo} width="44" height="44" alt="" className="size-11 rounded-md object-contain" />
            <span className="text-base">Ikayi Yange</span>
          </Link>
          <nav aria-label={rw ? "Aho wahera" : "Footer links"} className="flex flex-col items-center gap-3 text-center text-sm sm:items-start sm:text-left">
            <a href="/privacy.html" className="min-h-8 font-medium text-[#f1ddcc] underline-offset-4 hover:text-white hover:underline">{rw ? "Umutekano w'amakuru" : "Privacy policy"}</a>
            <a href="https://wa.me/250796919900" className="min-h-8 font-medium text-[#f1ddcc] underline-offset-4 hover:text-white hover:underline">{rw ? "Ubufasha kuri WhatsApp" : "Help on WhatsApp"}</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
