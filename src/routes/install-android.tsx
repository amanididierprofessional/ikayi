import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/install-android")({
  head: () => ({
    meta: [{ title: "Ikayi Yange · Google Play" }],
  }),
  component: InstallAndroid,
});

function InstallAndroid() {
  const { lang } = useI18n();
  const rw = lang === "rw";
  const steps = rw
    ? ["Fungura Google Play Store kuri telefone yawe.", "Shakisha “Ikayi Yange”.", "Kanda Install, hanyuma ukande Open."]
    : ["Open Google Play Store on your phone.", "Search for “Ikayi Yange”.", "Tap Install, then Open."];

  return (
    <main className="min-h-dvh bg-[#faf8f4] text-[#251911]">
      <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-10">
        <Link to="/welcome" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4">
          <ArrowLeft className="size-4" aria-hidden="true" /> {rw ? "Subira" : "Back"}
        </Link>
        <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
          {rw ? "Shyiramo Ikayi Yange kuri Google Play" : "Install Ikayi Yange from Google Play"}
        </h1>
        <p className="mt-4 border-l-2 border-[#af3c12] bg-[#f2ebe4] p-4 text-sm leading-relaxed">
          {rw ? "Ikayi Yange iracyategurwa kujya kuri Google Play. Nimara kuboneka, kurikiza izi ntambwe." : "Ikayi Yange is coming to Google Play. Follow these steps once it’s available."}
        </p>
        <ol className="mt-5 list-decimal space-y-3 border border-[#ded4ca] bg-white py-5 pl-10 pr-4">
          {steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
        <p className="mt-5 text-sm text-[#5d4d43]">
          {rw ? "Umaze kuyishyiramo, ushobora kwandika amadeni n’ubwishyu nta murandasi." : "After installation, you can record debts and repayments offline."}
        </p>
      </div>
    </main>
  );
}
