import { useCallback, useEffect, useState } from "react";
import { Cloud, CloudOff, Download, MessageCircle, Phone, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { clearDevice } from "@/lib/credit-db";
import { downloadCreditReport } from "@/lib/credit-report";
import { useI18n } from "@/lib/i18n";
import { fullSync, readAutoSync, readLastSync, requestAutoSync, SYNC_COMPLETED_EVENT } from "@/lib/sync";
import { supabaseConfigured } from "@/lib/supabase";
import { useConnectivity } from "@/hooks/use-connectivity";
import { getCloudBackupAccess, type CloudBackupAccess } from "@/lib/cloud-backup";
import { ensureSupabase } from "@/lib/supabase";

const AUTO_SYNC_KEY = "ikayi-sync-mode";

export function SettingsPage() {
  const { t, lang } = useI18n();
  const [appearance, setAppearance] = useState<"light" | "dark">("light");
  useEffect(() => {
    if (import.meta.env["VITE_NATIVE"] === "1") {
      setAppearance(document.documentElement.classList.contains("dark") ? "dark" : "light");
    }
  }, []);
  function changeAppearance(theme: "light" | "dark") {
    try {
      localStorage.setItem("ikayi-appearance", theme);
    } catch {
      // Apply the selection for the current session if storage is unavailable.
    }
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
    setAppearance(theme);
  }
  const rw = lang === "rw";
  const online = useConnectivity();
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [autoSync, setAutoSync] = useState(readAutoSync);
  const [backupAccess, setBackupAccess] = useState<CloudBackupAccess | null>(null);
  const [pairCode, setPairCode] = useState("");
  const [pairPhone, setPairPhone] = useState("");
  const [phoneBlocked, setPhoneBlocked] = useState(false);
  const phone = pairPhone.trim().replace(/[ ()-]/g, "");
  const phoneValid = /^(07|[+]2507)[0-9]{8}$/.test(phone);
  const [pairing, setPairing] = useState(false);

  useEffect(() => {
    void getCloudBackupAccess().then(setBackupAccess);
    const updateLastSync = () => setLastSync(readLastSync());
    updateLastSync();
    window.addEventListener(SYNC_COMPLETED_EVENT, updateLastSync);
    return () => window.removeEventListener(SYNC_COMPLETED_EVENT, updateLastSync);
  }, []);

  const linkPremiumPhone = useCallback(async () => {
    const client = await ensureSupabase();
    if (!client) { toast.error(rw ? "Cloud ntateguwe" : "Cloud is not configured"); return; }
    const code = pairCode.replace(/[^0-9]/g, "");
    if (!/^\d{5}$/.test(code)) { toast.error(rw ? "Andika kode y'imibare 5." : "Enter the 5-digit pairing code."); return; }
    if (!phoneValid) {
      toast.error(rw ? "Andika nimero ya MoMo wakoresheje wishyura, itangira na 07 cyangwa +2507." : "Enter the MoMo phone number you paid with, starting with 07 or +2507.");
      return;
    }
    setPhoneBlocked(false);
    setPairing(true);
    try {
      const { data, error } = await client.functions.invoke("device-pairing", { body: { action: "redeem_paid_backup", pin: code, phone } });
      if (error) {
        const response = error.context instanceof Response ? error.context : undefined;
        const failure = await response?.json().catch(() => null);
        if (response?.status === 423 && failure?.error === "phone_blocked") {
          setPhoneBlocked(true);
        } else if (failure?.error === "invalid_or_expired_code") {
          toast.error(rw ? "PIN cyangwa nimero ya MoMo si byo, cyangwa PIN yarangiye." : "The PIN or MoMo phone number is incorrect, or the PIN has expired.");
        } else if (response?.status === 429) {
          toast.error(rw ? "Wagerageje kenshi. Tegereza iminota 15." : "Too many attempts. Try again in 15 minutes.");
        } else {
          toast.error(rw ? "Cloud Backup ntibashije gufunguka. Ongera ugerageze." : "Could not open Cloud Backup. Please try again.");
        }
        return;
      }
      const tokenHash = typeof data?.token_hash === "string" ? data.token_hash : "";
      if (!tokenHash) throw new Error(data?.error || "Pairing code is invalid or expired");
      const { error: authError } = await client.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
      if (authError) throw authError;
      const access = await getCloudBackupAccess();
      setBackupAccess(access);
      if (!access.active) throw new Error("This account does not have active Cloud Backup access");
      setPairCode("");
      setPairPhone("");
      requestAutoSync();
      toast.success(rw ? "Telefone ihujwe na konti ya Premium." : "This phone is now linked to your Premium account.");
    } catch (error) {
      console.error(error);
      toast.error(rw ? "Cloud Backup ntibashije gufunguka. Ongera ugerageze." : "Could not open Cloud Backup. Please try again.");
    } finally {
      setPairing(false);
    }
  }, [pairCode, phone, phoneValid, rw]);

  const doSync = useCallback(async () => {
    if (!supabaseConfigured) {
      toast.error(rw ? "Cloud ntateguye" : "Cloud not configured");
      return;
    }
    if (!navigator.onLine) {
      toast.error(rw ? "Nta murandasi" : "You are offline");
      return;
    }
    setSyncing(true);
    try {
      const res = await fullSync();
      if (!res.ok) {
        toast.error(res.reason === "backup_not_active" ? (rw ? "Cloud backup ntirafungurwa kuri konti yawe." : "Cloud backup is not active on this account.") : (rw ? `Sync yananiwe: ${res.reason}` : `Sync failed: ${res.reason}`));
        return;
      }
      toast.success(t("syncDone"));
    } catch (e) {
      console.error(e);
      toast.error(rw ? "Sync yananiwe" : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }, [rw, t]);

  return (
    <div className="space-y-5 px-1">
      <section className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-bold">{rw ? "Raporo y'ikayi" : "Credit book report"}</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{rw ? "Manura PDF irimo impapuro zitandukanye z'abo bakurimo n'abo urimo." : "Export a clean PDF with separate pages for customers and suppliers."}</p>
        </div>
        <Button type="button" variant="outline" disabled={exporting} className="h-11 shrink-0 rounded-full px-3" onClick={async () => {
          setExporting(true);
          try {
            await downloadCreditReport("all", lang);
            toast.success(rw ? "Raporo ya PDF yiteguye kubikwa cyangwa koherezwa" : "PDF ready to save or share");
          } catch (error) {
            console.error(error);
            toast.error(rw ? "Raporo ntiyashoboye gukorwa" : "Could not create the PDF report");
          } finally {
            setExporting(false);
          }
        }}>
          <Download className="size-4" />
          {exporting ? (rw ? "Tegereza…" : "Preparing…") : (rw ? "Manura PDF" : "Export PDF")}
        </Button>
      </section>
      {import.meta.env["VITE_NATIVE"] === "1" && (
        <section className="rounded-2xl border bg-card p-4">
          <h2 id="ikayi-appearance-label" className="mb-3 font-bold">{rw ? "Imigaragarire" : "Appearance"}</h2>
          <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="ikayi-appearance-label">
            <Button type="button" variant={appearance === "light" ? "default" : "outline"}
              aria-pressed={appearance === "light"} onClick={() => changeAppearance("light")}>
              {rw ? "Umucyo" : "Light"}
            </Button>
            <Button type="button" variant={appearance === "dark" ? "default" : "outline"}
              aria-pressed={appearance === "dark"} onClick={() => changeAppearance("dark")}>
              {rw ? "Umwijima" : "Dark"}
            </Button>
          </div>
        </section>
      )}
      <section className="space-y-3">
        <div className="mb-3 flex items-center gap-2">
          {online ? <Cloud className="size-5 text-primary" /> : <CloudOff className="size-5 text-muted-foreground" />}
          <h2 className="font-bold">{t("cloudSync")}</h2>
        </div>
        {backupAccess?.active && (
          <p className="text-xs text-muted-foreground">
            {online
              ? rw
                ? "Uri online. Sync ishyira amakuru yawe mu cloud."
                : "You are online. Sync uploads and downloads your credit book."
              : rw
                ? "Nta murandasi. Amakuru agumana kuri iyi telefone."
                : "Offline. Data stays on this phone until you sync."}
          </p>
        )}
        {backupAccess?.active ? (
          <>
            <label htmlFor="ikayi-auto-sync" className="mb-3 flex cursor-pointer select-none items-center gap-3 text-sm">
              <Checkbox
                id="ikayi-auto-sync"
                checked={autoSync}
                className="h-5 w-5 rounded-full"
                onCheckedChange={(checked) => {
                  const on = checked === true;
                  setAutoSync(on);
                  try {
                    localStorage.setItem(AUTO_SYNC_KEY, on ? "auto" : "manual");
                    if (on) requestAutoSync();
                  } catch {
                    setAutoSync(readAutoSync());
                    toast.error(rw ? "Ihitamo ntiryabitswe" : "Could not save this setting");
                  }
                }}
              />
              {t("autoSync")}
            </label>
            <p className="mb-3 pl-6 text-xs leading-relaxed text-muted-foreground">{t("autoSyncHint")}</p>
            <Button className="h-12 w-full rounded-full" disabled={syncing || !online} onClick={() => void doSync()}>
              {syncing ? (rw ? "Birimo…" : "Syncing…") : t("syncNow")}
            </Button>
            {lastSync ? (
              <p className="mt-2 text-center text-[11px] text-muted-foreground">
                {rw ? "Sync iheruka" : "Last sync"}: {new Date(lastSync).toLocaleString()}
              </p>
            ) : null}
          </>
        ) : (
          <div className="rounded-[14px] bg-[#E87828] p-4 text-white shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Cloud className="size-5" />
              Cloud Backup
            </div>
            <p className="mt-2 text-xs leading-5 text-white/95">
              {rw
                ? "Cloud Backup ibika kopi y'amakuru yawe kuri internet kugira ngo uyagarure igihe uhinduye telefone."
                : "Cloud Backup saves a copy of your credit book online, so you can restore your records if you change phones."}
            </p>
            <p className="mt-3 border-t border-white/25 pt-3 text-xs leading-5 text-white/95">
              {rw
                ? "Niba waramaze kwishyura no kwemezwa, huza iyi telefone na konti yawe ukoresheje kode yo ku rubuga."
                : "Already paid and verified? Link this phone to your account using the pairing code from the Cloud Backup website page."}
            </p>
            <div className="mt-3 space-y-2">
              <label htmlFor="ikayi-payment-phone" className="block text-xs font-semibold">{rw ? "Nimero wishyuriyeho (MoMo)" : "Phone number you paid with (MoMo)"}</label>
              <Input id="ikayi-payment-phone" value={pairPhone} onChange={(event) => { setPairPhone(event.target.value); setPhoneBlocked(false); }} inputMode="tel" autoComplete="tel" placeholder="07XXXXXXXX" className="h-12 rounded-xl border-white/40 bg-white text-base text-[#382B24] placeholder:text-[#A88D7A]" />
              <label htmlFor="ikayi-device-pair-code" className="block text-xs font-semibold">{rw ? "Kode yo guhuza telefone" : "Phone pairing code"}</label>
              <Input id="ikayi-device-pair-code" aria-describedby="ikayi-backup-pin-help" value={pairCode} onChange={(event) => setPairCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 5))} autoCapitalize="characters" autoComplete="off" maxLength={5} inputMode="numeric" placeholder="00000" className="h-12 rounded-xl border-white/40 bg-white text-center font-mono text-lg font-bold tracking-[0.22em] text-[#382B24] placeholder:text-[#A88D7A]" />
              <p id="ikayi-backup-pin-help" className="text-xs leading-5 text-white/95">
                {rw
                  ? "Kugira ngo ubone PIN ya Cloud Backup, jya ku rubuga rwemewe rwa Ikayi Yange."
                  : "To get a Cloud Backup PIN, visit the official Ikayi Yange website."}
              </p>
              <Button type="button" variant="secondary" className="h-11 w-full rounded-full font-semibold" disabled={pairing || !online || !phoneValid || pairCode.length !== 5} onClick={() => void linkPremiumPhone()}>
                {pairing ? (rw ? "Birahuza…" : "Linking…") : (rw ? "Huza telefone" : "Link this phone")}
              </Button>
              {phoneBlocked && (
                <p role="alert" className="rounded-lg bg-white p-3 text-sm font-medium text-[#382B24]">
                  {rw
                    ? "Iyi nimero yafunzwe nyuma yo kwinjiza PIN itari yo inshuro 5. Koresha buto y’ubufasha iri muri iyi app utuvugishe."
                    : "This phone number was blocked after five wrong PINs. Use the contact button in this app to reach us."}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      <div className="space-y-2">
        <Button type="button" variant="destructive" className="h-12 w-full rounded-full font-semibold text-white" onClick={() => setReset(true)}>
          <Trash2 className="size-4" />
          {t("reset")}
        </Button>
      </div>

      <section className="space-y-2 rounded-2xl border bg-card p-4">
        <h2 className="text-sm font-bold">{rw ? "Ibanga n’amakuru yawe" : "Privacy and your data"}</h2>
        <a href="/privacy.html" className="block min-h-11 py-2 text-sm font-medium underline underline-offset-4">
          {rw ? "Politiki y’ibanga" : "Privacy policy"}
        </a>
        <a href="/cloud-account-deletion.html" className="block min-h-11 py-2 text-sm font-medium underline underline-offset-4">
          {rw ? "Saba gusiba konti ya Cloud Backup" : "Request Cloud Backup account deletion"}
        </a>
      </section>

      <section className="border-t pt-5">
        <p className="mb-3 text-center text-xs text-muted-foreground">{t("contactDev")}</p>
        <div className="flex justify-center gap-3">
          <Button asChild variant="outline" className="rounded-full">
            <a href="tel:0796919900">
              <Phone className="size-4" />
              {rw ? "Hamagara" : "Call"}
            </a>
          </Button>
          <Button asChild variant="outline" className="rounded-full border-success/40 text-success hover:bg-success/10">
            <a href="https://wa.me/250796919900" target="_blank" rel="noreferrer">
              <MessageCircle className="size-4" />
              WhatsApp
            </a>
          </Button>
        </div>
      </section>

      <p className="flex items-center justify-center gap-1.5 pt-3 text-[11px] text-muted-foreground">
        <ShieldCheck className="size-3.5" />
        Ikayi · {rw ? "Ikayi y'amadeni" : "Your credit book"}
      </p>

      <Drawer open={reset} onOpenChange={setReset}>
        <DrawerContent className="mx-auto max-w-md">
          <DrawerHeader>
            <DrawerTitle>{rw ? "Siba amakuru ya Ikayi?" : "Clear Ikayi data?"}</DrawerTitle>
            <DrawerDescription>
              {rw
                ? "Ibi bisiba amadeni n'ubwishyu biri kuri iyi telefone. Kopi iri muri Cloud Backup ntisibwa."
                : "Deletes debts and payments stored on this device. Any remote Cloud Backup copy is not deleted."}
            </DrawerDescription>
          </DrawerHeader>
          <div className="space-y-2 p-4 pb-7">
            <Button
              variant="destructive"
              disabled={busy}
              className="h-12 w-full rounded-full font-semibold text-white"
              onClick={async () => {
                setBusy(true);
                try {
                  await clearDevice();
                  setReset(false);
                  toast.success(t("resetPhoneDone"));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {rw ? "Siba kuri iyi telefone" : "Clear this device"}
            </Button>
            <Button variant="ghost" className="w-full rounded-full" onClick={() => setReset(false)}>
              {t("cancel")}
            </Button>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
