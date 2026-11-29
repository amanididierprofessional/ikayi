import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Cloud, CloudOff, LogOut, MessageCircle, Phone, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { clearDevice } from "@/lib/credit-db";
import { useI18n } from "@/lib/i18n";
import { isLoggedIn, signOutLocal } from "@/lib/auth";
import { fullSync } from "@/lib/sync";
import { AuthCard } from "./AuthCard";
import { canSync, readSyncPlan, SYNC_PRICE_RWF, type SyncPlan } from "@/lib/sync-plan";
import { useConnectivity } from "@/hooks/use-connectivity";

const LAST_SYNC_KEY = "ikayi-last-sync-at";
const AUTO_SYNC_KEY = "ikayi-sync-mode";

function readAutoSync(): boolean {
  try {
    return localStorage.getItem(AUTO_SYNC_KEY) === "auto";
  } catch {
    return false;
  }
}

function readLastSync(): number | null {
  try {
    const v = localStorage.getItem(LAST_SYNC_KEY);
    if (!v) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function writeLastSync(ts: number) {
  try {
    localStorage.setItem(LAST_SYNC_KEY, String(ts));
  } catch {
    /* */
  }
}

export function SettingsPage() {
  const { t, lang } = useI18n();
  const rw = lang === "rw";
  const online = useConnectivity();
  const [authed, setAuthed] = useState(false);
  const [plan, setPlan] = useState<SyncPlan | null>(null);
  const [syncScreen, setSyncScreen] = useState<"offer" | "auth" | "registered" | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [autoSync, setAutoSync] = useState(readAutoSync);

  useEffect(() => {
    void isLoggedIn().then(setAuthed);
    setLastSync(readLastSync());
  }, []);

  useEffect(() => {
    if (!online) return;
    let cancelled = false;
    const refresh = () => void readSyncPlan().then((result) => {
      if (!cancelled) setPlan(result);
    });
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", refresh);
    };
  }, [online, authed]);

  const doSync = useCallback(async () => {
    if (!navigator.onLine) {
      toast.error(rw ? "Nta murandasi" : "You are offline");
      return;
    }
    setSyncing(true);
    try {
      const current = await readSyncPlan();
      setPlan(current);
      if (!canSync(current)) {
        setSyncScreen("offer");
        return;
      }
      const res = await fullSync();
      if (!res.ok) {
        toast.error(rw ? `Sync yananiwe: ${res.reason}` : `Sync failed: ${res.reason}`);
        return;
      }
      const now = Date.now();
      writeLastSync(now);
      setLastSync(now);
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
      <section className="rounded-2xl bg-card p-4 shadow-card">
        <div className="mb-3 flex items-center gap-2">
          {online ? <Cloud className="size-5 text-primary" /> : <CloudOff className="size-5 text-muted-foreground" />}
          <h2 className="font-bold">{t("cloudSync")}</h2>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          {rw
            ? `Guhuza amakuru kuri murandasi ni ${SYNC_PRICE_RWF} RWF ku kwezi. Gukoresha Ikayi kuri iyi telefone ni ubuntu.`
            : `Online sync costs ${SYNC_PRICE_RWF} RWF per month. Using Ikayi on this phone is free.`}
        </p>
        {plan?.status === "renew-soon" && (
          <p className="mb-3 text-sm">{rw ? "Igihe cyo kongera kwishyura kiregereje." : "Your sync subscription is due within three days."}</p>
        )}
        {plan?.status === "grace" && (
          <p className="mb-3 text-sm">{rw ? "Ntabwo wishyuye uku kwezi. Ufite iminsi ibiri y'inyongera." : "This month’s payment is overdue. Sync stays available during the two-day grace period."}</p>
        )}
        {plan?.status === "expired" && (
          <p className="mb-3 text-sm">{rw ? "Guhuza amakuru byahagaze. Ushobora gukomeza gukoresha Ikayi kuri iyi telefone." : "Online sync is paused. You can still use Ikayi on this phone."}</p>
        )}
        {plan && canSync(plan) && (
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
                  } catch {
                    setAutoSync(readAutoSync());
                    toast.error(rw ? "Ihitamo ntiryabitswe" : "Could not save this setting");
                  }
                }}
              />
              {t("autoSync")}
            </label>
            <p className="mb-3 pl-6 text-xs leading-relaxed text-muted-foreground">{t("autoSyncHint")}</p>
          </>
        )}
        <Button
          className="h-12 w-full rounded-full"
          disabled={syncing}
          onClick={() => {
            if (plan && canSync(plan)) void doSync();
            else setSyncScreen("offer");
          }}
        >
          {syncing ? (rw ? "Birimo…" : "Syncing…") : t("syncNow")}
        </Button>
        {lastSync ? (
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            {rw ? "Sync iheruka" : "Last sync"}: {new Date(lastSync).toLocaleString()}
          </p>
        ) : null}
      </section>

      <div className="space-y-2">
        {authed && (
          <Button
            variant="outline"
            className="h-12 w-full rounded-full"
            onClick={async () => {
              await signOutLocal();
              sessionStorage.removeItem("ikayi-device-mode");
              window.location.reload();
            }}
          >
            <LogOut className="size-4" />
            {t("logout")}
          </Button>
        )}
        <Button type="button" variant="destructive" className="h-12 w-full rounded-full font-semibold text-white" onClick={() => setReset(true)}>
          <Trash2 className="size-4" />
          {t("reset")}
        </Button>
      </div>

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

      {syncScreen === "auth" && (
        <AuthCard
          onContinueOnPhone={() => setSyncScreen(null)}
          onAuthed={(registered) => {
            setAuthed(true);
            void readSyncPlan().then(setPlan);
            setSyncScreen(registered ? "registered" : "offer");
          }}
        />
      )}

      <Drawer
        open={syncScreen === "offer" || syncScreen === "registered"}
        onOpenChange={(open) => { if (!open) setSyncScreen(null); }}
      >
        <DrawerContent className="mx-auto max-w-md">
          <DrawerHeader>
            {syncScreen === "registered" ? (
              <>
                <BadgeCheck className="mx-auto size-16 text-primary" aria-hidden="true" />
                <DrawerTitle>{rw ? "Byaciyemo" : "Success"}</DrawerTitle>
                <DrawerDescription>{rw ? "Kwiyandikisha byagenze neza" : "Your account is ready."}</DrawerDescription>
              </>
            ) : (
              <>
                <DrawerTitle>{rw ? "Guhuza amakuru kuri murandasi" : "Online sync"}</DrawerTitle>
                <DrawerDescription>
                  {rw ? `${SYNC_PRICE_RWF} RWF ku kwezi` : `${SYNC_PRICE_RWF} RWF per month`}
                </DrawerDescription>
              </>
            )}
          </DrawerHeader>
          <div className="space-y-2 px-4 pb-8">
            {syncScreen === "registered" ? (
              <Button className="w-full rounded-full" onClick={() => setSyncScreen("offer")}>
                {rw ? "Komeza" : "Continue"}
              </Button>
            ) : plan && canSync(plan) ? (
              <Button className="w-full rounded-full" onClick={() => {
                setSyncScreen(null);
                void doSync();
              }}>{t("syncNow")}</Button>
            ) : !authed ? (
              <Button className="w-full rounded-full" onClick={() => setSyncScreen("auth")}>
                {rw ? "Injira cyangwa ufungure konti" : "Sign in or create an account"}
              </Button>
            ) : (
              <p className="text-center text-sm text-muted-foreground">
                {rw ? "Uburyo bwo kwishyura buzaboneka vuba." : "Payments will be available soon."}
              </p>
            )}
            <Button variant="outline" className="w-full rounded-full" onClick={() => setSyncScreen(null)}>
              {rw ? "Komeza kuri iyi telefone" : "Continue on this phone"}
            </Button>
          </div>
        </DrawerContent>
      </Drawer>

      <Drawer open={reset} onOpenChange={setReset}>
        <DrawerContent className="mx-auto max-w-md">
          <DrawerHeader>
            <DrawerTitle>{rw ? "Siba amakuru ya Ikayi?" : "Clear Ikayi data?"}</DrawerTitle>
            <DrawerDescription>
              {rw
                ? "Ibi bisiba amadeni n'ubwishyu kuri iyi telefone. Konti yawe ntishirwa."
                : "Deletes debts and payments on this device. Your account stays signed in."}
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
