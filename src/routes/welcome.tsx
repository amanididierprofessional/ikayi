import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Cloud,
  Smartphone,
  WifiOff,
} from "lucide-react";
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
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-6">
          <Link to="/welcome" className="inline-flex min-h-11 items-center gap-2 font-bold">
            <img src={logo} width="36" height="36" alt="" className="size-9 rounded-md" /> Ikayi Yange
          </Link>
          <nav aria-label={rw ? "Amapaji" : "Site navigation"} className="flex flex-wrap items-center gap-2 sm:gap-5">
            <Link to="/cloud-backup" className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold hover:underline">
              <Cloud className="size-4" aria-hidden="true" /> Cloud Backup
            </Link>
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
        <section className="mx-auto grid max-w-6xl gap-6 px-4 py-7 sm:px-6 md:grid-cols-[0.9fr_1.1fr] md:items-center md:gap-8 md:py-12">
          <div className="min-w-0">
            <h1 className="max-w-xl text-balance text-4xl font-bold leading-[1.06] tracking-tight lg:text-6xl">
              {rw ? "Ikayi y’amadeni yawe, kuri telefone" : "Your credit book, on your phone"}
            </h1>
            <p className="mt-4 max-w-md text-base leading-relaxed text-[#5d4d43]">
              {rw ? "Andika kandi ukurikirane amadeni y’iduka ryawe, n’igihe udafite murandasi." : "Record and track your shop’s debts, even when you’re offline."}
            </p>
            <Link to="/install-android" className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-[#af3c12] px-4 py-2 text-sm font-bold text-white hover:bg-[#89300f] sm:w-auto">
              <Smartphone className="size-4" aria-hidden="true" /> {rw ? "Uko ushyiramo kuri Google Play" : "Google Play install guide"}
            </Link>
          </div>
          <img src="/checkout-shop.jpg" alt="" width="960" height="640" fetchPriority="high" className="aspect-[2/1] w-full rounded-md object-cover md:aspect-[3/2]" />
        </section>
        <section className="bg-[#302117] text-[#fff8ee]">
          <div className="mx-auto grid max-w-6xl divide-y divide-[#796252] px-4 sm:grid-cols-2 sm:divide-x sm:divide-y-0 sm:px-6">
            <div className="py-6 sm:pr-6">
              <h2 className="flex items-center gap-2 text-lg font-bold"><WifiOff className="size-5" aria-hidden="true" /> {rw ? "Ikora nta murandasi" : "Works offline"}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#f1ddcc]">{rw ? "Andika amadeni n’ubwishyu. Amakuru aguma kuri telefone yawe." : "Record debts and repayments. Your records stay on your phone."}</p>
            </div>
            <div className="py-6 sm:pl-6">
              <h2 className="text-lg font-bold">Cloud Backup</h2>
              <Link to="/cloud-backup" className="mt-1 inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4">
                {rw ? "Menya ibyerekeye Cloud Backup" : "Explore Cloud Backup"} <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm sm:px-6">
        <span>Ikayi Yange</span>
        <a href="https://wa.me/250796919900" className="inline-flex min-h-11 items-center font-semibold underline">{rw ? "Ubufasha kuri WhatsApp" : "Help on WhatsApp"}</a>
      </footer>
    </div>
  );
}
