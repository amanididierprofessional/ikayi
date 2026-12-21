import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { useEffect, useRef, useState } from "react";
import { Cloud, Smartphone } from "lucide-react";
const logo = "/feather-app-icon-transparent-1024.png";
import { CloudBackupPage } from "./cloud-backup";
import { cn } from "@/lib/utils";
import { isNativePlatform } from "@/lib/app-mode";

export const Route = createFileRoute("/welcome")({
  head: () => ({
    meta: [
      { title: "Ikayi Yange | Ikayi y'amadeni yawe" },
      {
        name: "description",
        content:
          "Ikayi Yange ni application yo gucunga amadeni n'ubwishyu. Abandimo amadeni, abo ndimo amadeni, cloud sync. Ikora nta murandasi.",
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
  const rw = lang === "rw";
  const [panel, setPanel] = useState<"install" | "backup" | "recovery">("install");
  const panelHeading = useRef<HTMLHeadingElement>(null);
  const backupOpen = panel !== "install";

  function showPanel(next: "install" | "backup" | "recovery") {
    setPanel(next);
    window.requestAnimationFrame(() => panelHeading.current?.focus());
  }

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
            <button type="button" onClick={() => showPanel("backup")} aria-pressed={panel === "backup"} className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold hover:underline">
              <Cloud className="size-4" aria-hidden="true" /> Cloud Backup
            </button>
            <button type="button" onClick={() => showPanel("recovery")} aria-controls="welcome-side-panel" aria-pressed={panel === "recovery"} className="min-h-11 px-2 text-sm font-semibold underline underline-offset-4">{rw ? "Wibagiwe PIN? Reba ubusabe" : "Forgot PIN? Check status"}</button>
            <div className="flex rounded-sm border border-[#958575]" aria-label={rw ? "Ururimi" : "Language"}>
              {(["rw", "en"] as const).map((language) => (
                <button key={language} type="button" onClick={() => setLang(language)} aria-pressed={lang === language} className={cn("min-h-11 min-w-11 px-2 text-sm font-bold uppercase", lang === language && "bg-[#af3c12] text-white")}>
                  {language}
                </button>
              ))}
            </div>
          </nav>
        </div>
      </header>
      <main>
        <section className="grid w-full gap-4 px-3 py-5 sm:px-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:items-start lg:gap-5">
          <div className={cn("min-w-0 rounded-sm border border-[#ded4ca] bg-white", backupOpen && "hidden lg:block")}>
            <div className="p-5 sm:p-7">
              <h1 className="text-balance text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
                {rw ? "Ikayi y’amadeni yawe, kuri telefone" : "Your credit book, on your phone"}
              </h1>
              <p className="mt-3 max-w-lg text-base leading-relaxed text-[#5d4d43]">
                {rw ? "Andika kandi ukurikirane amadeni y’iduka ryawe, n’igihe udafite murandasi." : "Record and track your shop’s debts, even when you’re offline."}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button type="button" onClick={() => showPanel("install")} aria-pressed={!backupOpen} aria-controls="welcome-side-panel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-sm bg-[#af3c12] px-4 py-2 text-sm font-bold text-white hover:bg-[#89300f]">
                  <Smartphone className="size-4" aria-hidden="true" /> {rw ? "Uko ushyiramo app" : "How to install"}
                </button>
                <button type="button" onClick={() => showPanel("backup")} aria-pressed={backupOpen} aria-controls="welcome-side-panel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-sm border border-[#766458] px-4 py-2 text-sm font-bold hover:bg-[#f1ebe3]">
                  <Cloud className="size-4" aria-hidden="true" /> Cloud Backup
                </button>
              </div>
            </div>
            <img src="/checkout-shop.jpg" alt="" width="960" height="640" fetchPriority="high" className="aspect-[2/1] w-full object-cover" />
          </div>
          <section id="welcome-side-panel" aria-labelledby="welcome-panel-title" className="min-w-0 rounded-sm border border-[#ded4ca] bg-white p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#ded4ca] pb-3">
              <h2 ref={panelHeading} tabIndex={-1} id="welcome-panel-title" className="text-xl font-bold">
                {backupOpen ? "Cloud Backup" : (rw ? "Shyiramo kuri Google Play" : "Install from Google Play")}
              </h2>
              {backupOpen && <button type="button" onClick={() => showPanel("install")} className="min-h-11 px-2 text-sm font-semibold underline">{rw ? "Subira" : "Back"}</button>}
            </div>
            {backupOpen ? <CloudBackupPage key={panel} embedded language={lang} startWithRecovery={panel === "recovery"} /> : (
              <>
                <p className="text-sm text-[#5d4d43]">{rw ? "Ikayi Yange iracyategurwa kujya kuri Google Play." : "Ikayi Yange is coming to Google Play."}</p>
                <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-relaxed">
                  <li>{rw ? "Fungura Google Play Store." : "Open Google Play Store."}</li>
                  <li>{rw ? "Shakisha Ikayi Yange." : "Search for Ikayi Yange."}</li>
                  <li>{rw ? "Nimara kuboneka, kanda Install, hanyuma Open." : "Once it’s listed, tap Install, then Open."}</li>
                </ol>
              </>
            )}
          </section>
        </section>
      </main>
      <footer className="bg-[#302117] text-[#fff8ee]">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-center gap-8 px-5 py-9 sm:flex-row sm:gap-20 sm:px-6">
          <Link to="/welcome" className="inline-flex w-fit flex-col items-center gap-2 font-bold" aria-label="Ikayi Yange home">
            <img src={logo} width="44" height="44" alt="" className="size-11 rounded-md object-contain" />
            <span className="text-base">Ikayi Yange</span>
          </Link>
          <nav aria-label={rw ? "Aho wahera" : "Footer links"} className="flex flex-col items-center gap-3 text-center text-sm sm:items-start sm:text-left">
            <a href="/privacy.html" className="min-h-8 font-medium text-[#f1ddcc] underline-offset-4 hover:text-white hover:underline">{rw ? "Politiki y’ibanga" : "Privacy policy"}</a>
            <a href="/cloud-account-deletion.html" className="min-h-8 font-medium text-[#f1ddcc] underline-offset-4 hover:text-white hover:underline">{rw ? "Saba gusiba konti ya Cloud Backup" : "Request Cloud Backup account deletion"}</a>
            <a href="https://wa.me/250796919900" className="min-h-8 font-medium text-[#f1ddcc] underline-offset-4 hover:text-white hover:underline">{rw ? "Ubufasha kuri WhatsApp" : "Help on WhatsApp"}</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
