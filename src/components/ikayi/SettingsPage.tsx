import { useEffect, useState } from "react";
import { Download, MessageCircle, Phone, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { clearDevice } from "@/lib/credit-db";
import { downloadCreditReport } from "@/lib/credit-report";
import { useI18n } from "@/lib/i18n";

export function SettingsPage() {
  const { t, lang } = useI18n();
  const rw = lang === "rw";
  const [appearance, setAppearance] = useState<"light" | "dark">("light");
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (import.meta.env["VITE_NATIVE"] === "1") setAppearance(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  function changeAppearance(theme: "light" | "dark") {
    try { localStorage.setItem("ikayi-appearance", theme); } catch { /* Current-session fallback. */ }
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
    setAppearance(theme);
  }

  return (
    <div className="space-y-5 px-1">
      <section className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-bold">{rw ? "Raporo y'ikayi" : "Credit book report"}</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{rw ? "Manura PDF irimo impapuro zitandukanye z'abo bakurimo n'abo urimo." : "Export a clean PDF with separate pages for customers and suppliers."}</p>
        </div>
        <Button type="button" variant="outline" disabled={exporting} className="h-11 shrink-0 rounded-full px-3" onClick={async () => {
          setExporting(true);
          try { await downloadCreditReport("all", lang); toast.success(rw ? "Raporo ya PDF yiteguye kubikwa cyangwa koherezwa" : "PDF ready to save or share"); }
          catch (error) { console.error(error); toast.error(rw ? "Raporo ntiyashoboye gukorwa" : "Could not create the PDF report"); }
          finally { setExporting(false); }
        }}>
          <Download className="size-4" />{exporting ? (rw ? "Tegereza…" : "Preparing…") : (rw ? "Manura PDF" : "Export PDF")}
        </Button>
      </section>

      {import.meta.env["VITE_NATIVE"] === "1" && (
        <section className="rounded-2xl border bg-card p-4">
          <h2 id="ikayi-appearance-label" className="mb-3 font-bold">{rw ? "Imigaragarire" : "Appearance"}</h2>
          <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="ikayi-appearance-label">
            <Button type="button" variant={appearance === "light" ? "default" : "outline"} aria-pressed={appearance === "light"} onClick={() => changeAppearance("light")}>{rw ? "Umucyo" : "Light"}</Button>
            <Button type="button" variant={appearance === "dark" ? "default" : "outline"} aria-pressed={appearance === "dark"} onClick={() => changeAppearance("dark")}>{rw ? "Umwijima" : "Dark"}</Button>
          </div>
        </section>
      )}

      <Button type="button" variant="destructive" className="h-12 w-full rounded-full font-semibold text-white" onClick={() => setReset(true)}>
        <Trash2 className="size-4" />{t("reset")}
      </Button>

      <section className="space-y-2 rounded-2xl border bg-card p-4">
        <h2 className="text-sm font-bold">{rw ? "Ibanga n’amakuru yawe" : "Privacy and your data"}</h2>
        <a href="/privacy.html" className="block min-h-11 py-2 text-sm font-medium underline underline-offset-4">{rw ? "Umutekano w'amakuru" : "Privacy policy"}</a>
      </section>

      <section className="space-y-3 rounded-2xl border bg-card p-4">
        <div className="text-center">
          <h2 className="text-sm font-bold">{rw ? "Ukeneye ubufasha cyangwa ufite igitekerezo?" : "Need help or have a suggestion?"}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{rw ? "Twishimiye kukumva. Twandikire cyangwa uduhamagare." : "We'd love to hear from you. Message or call us anytime."}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button asChild variant="outline" className="rounded-full"><a href="tel:+250796919900"><Phone className="size-4" />+250 796 919 900</a></Button>
          <Button asChild variant="outline" className="rounded-full border-success/40 text-success hover:bg-success/10"><a href="https://wa.me/250796919900" target="_blank" rel="noreferrer"><MessageCircle className="size-4" />WhatsApp</a></Button>
        </div>
      </section>

      <p className="flex items-center justify-center gap-1.5 pt-3 text-[11px] text-muted-foreground"><ShieldCheck className="size-3.5" />Ikayi · {rw ? "Ikayi y'amadeni" : "Your credit book"}</p>

      <Drawer open={reset} onOpenChange={setReset}>
        <DrawerContent className="mx-auto max-w-md">
          <DrawerHeader>
            <DrawerTitle>{rw ? "Siba amakuru ya Ikayi?" : "Clear Ikayi data?"}</DrawerTitle>
            <DrawerDescription>{rw ? "Ibi bisiba amadeni n'ubwishyu bibitswe kuri iyi telefone." : "This clears the debts and payments stored on this phone."}</DrawerDescription>
          </DrawerHeader>
          <div className="space-y-2 p-4 pb-7">
            <Button variant="destructive" disabled={busy} className="h-12 w-full rounded-full font-semibold text-white" onClick={async () => {
              setBusy(true);
              try { await clearDevice(); setReset(false); toast.success(t("resetPhoneDone")); }
              finally { setBusy(false); }
            }}>{rw ? "Siba kuri iyi telefone" : "Clear this device"}</Button>
            <Button variant="ghost" className="w-full rounded-full" onClick={() => setReset(false)}>{t("cancel")}</Button>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
