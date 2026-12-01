import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft, ArrowRight, BadgeCheck, CheckCircle2, Clock3, Cloud, Copy,
  LockKeyhole, ShieldCheck, Smartphone, Sparkles, WalletCards,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthCard } from "@/components/ikayi/AuthCard";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { ensureSupabase, supabaseConfigured } from "@/lib/supabase";
import { submitCloudBackupPayment, type BackupPlan } from "@/lib/cloud-backup";
const logo = "/feather-app-icon-transparent-1024.png";

export const Route = createFileRoute("/cloud-backup")({
  head: () => ({
    meta: [
      { title: "Cloud Backup — Ikayi Yange" },
      { name: "description", content: "Secure cloud backup for your Ikayi Yange credit book." },
    ],
  }),
  component: CloudBackupPage,
});

const PAYMENT_NUMBER = "0796919900";

function CloudBackupPage() {
  const navigate = useNavigate();
  const { lang } = useI18n();
  const rw = lang === "rw";
  const [plan, setPlan] = useState<BackupPlan>("yearly");
  const [payerName, setPayerName] = useState("");
  const [payerPhone, setPayerPhone] = useState("");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [active, setActive] = useState(false);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [pairingCode, setPairingCode] = useState("");
  const [pairingExpiresAt, setPairingExpiresAt] = useState<number | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      navigate({ to: "/", replace: true });
      return;
    }
    let cancelled = false;
    void (async () => {
      const client = await ensureSupabase();
      if (!client || !supabaseConfigured) {
        if (!cancelled) {
          setSignedIn(false);
          setError(rw ? "Serivisi ya Cloud ntiteguye. Ongera ugerageze nyuma." : "Cloud service is not configured yet. Please try again later.");
        }
        return;
      }
      const { data, error: sessionError } = await client.auth.getSession();
      if (cancelled) return;
      if (sessionError) {
        setError(sessionError.message);
        setSignedIn(false);
        return;
      }
      const user = data.session?.user;
      setSignedIn(!!user);
      if (!user) return;
      const [{ data: requests, error: requestError }, { data: access, error: accessError }] = await Promise.all([
        client.from("cloud_backup_payments").select("id,status").eq("user_id", user.id).eq("status", "pending").limit(1),
        client.from("cloud_backup_access").select("status,expires_at").eq("user_id", user.id).maybeSingle(),
      ]);
      if (cancelled) return;
      if (requestError || accessError) {
        setError(rw
          ? "Ntibyashobotse gusoma amakuru ya Cloud. Reba ko imbonerahamwe za Cloud Backup zashyizwe muri Supabase."
          : "Could not load Cloud Backup account status. Check that the Cloud Backup database migration has been applied.");
        return;
      }
      setPending(!!requests?.length);
      setActive(access?.status === "active" && !!access.expires_at && new Date(access.expires_at).getTime() > Date.now());
    })();
    return () => { cancelled = true; };
  }, [navigate, rw]);

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(PAYMENT_NUMBER);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(rw ? "Koporora byanze. Andika nimero iri hejuru." : "Could not copy. Please type the number shown above.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await submitCloudBackupPayment({ payerName, payerPhone, plan });
      if (!result.ok) {
        const messages: Record<string, string> = {
          cloud_unavailable: rw ? "Cloud ntishoboye kuboneka." : "Cloud service is unavailable.",
          sign_in_required: rw ? "Banza winjire muri konti yawe." : "Please sign in before submitting payment.",
          payment_service_unavailable: rw ? "Serivisi y'ubwishyu ntiboneka. Reba imiterere ya Cloud Backup muri Supabase." : "Payment service is unavailable. Check the Cloud Backup database setup in Supabase.",
          already_pending: rw ? "Usanzwe ufite ubusabe butegereje kugenzurwa." : "You already have a payment waiting for review.",
          submit_failed: rw ? "Kohereza ubusabe byanze. Ongera ugerageze." : "Payment submission failed. Please try again.",
        };
        setError(messages[result.reason] || result.reason);
        return;
      }
      setSubmitted(true);
      setPending(true);
    } catch (cause) {
      console.error(cause);
      setError(rw ? "Habaye ikibazo mu kohereza ubusabe. Ongera ugerageze." : "Something went wrong while submitting. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function generatePairingCode() {
    const client = await ensureSupabase();
    if (!client) {
      setError(rw ? "Cloud ntiteguye." : "Cloud is not configured.");
      return;
    }
    setGeneratingCode(true);
    setError("");
    try {
      const { data: userData, error: userError } = await client.auth.getUser();
      if (userError) throw userError;
      if (!userData.user?.email) {
        setError(rw
          ? "Konti yawe ikeneye email yemejwe kugira ngo ihuze telefone. Injira ukoresheje konti ifite email."
          : "This account needs a verified email address to securely link a phone. Sign in with an account that has an email address.");
        return;
      }
      const { data, error: invokeError } = await client.functions.invoke("device-pairing", { body: { action: "create" } });
      if (invokeError) throw invokeError;
      const code = typeof data?.code === "string" ? data.code : "";
      if (!/^\d{5}$/.test(code)) throw new Error(data?.error || "Pairing service returned an invalid code.");
      setPairingCode(code);
      setPairingExpiresAt(Date.now() + (Number(data.expires_in) || 600) * 1000);
    } catch (cause) {
      console.error(cause);
      setError(rw
        ? "Kode ntiyakozwe. Reba ko device-pairing Edge Function na SQL yayo byashyizwe muri Supabase."
        : "Could not generate a code. Confirm the device-pairing Edge Function and its SQL migration are deployed in Supabase.");
    } finally {
      setGeneratingCode(false);
    }
  }

  async function copyPairingCode() {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(rw ? "Koporora kode byanze." : "Could not copy the pairing code.");
    }
  }

  return (
    <div className="marketing-page min-h-dvh bg-background text-foreground">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
        <Link to="/welcome" className="flex items-center gap-2.5">
          <img src={logo} alt="" width="40" height="40" decoding="async" fetchPriority="high" className="size-10 rounded-xl" />
          <span className="font-bold tracking-tight">Ikayi Yange</span>
        </Link>
        <Link to="/welcome" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> {rw ? "Subira" : "Back"}
        </Link>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-16 pt-3 sm:px-6 sm:pt-8">
        <section className="relative overflow-hidden rounded-[30px] bg-[#29231F] px-6 py-8 text-white shadow-xl sm:px-10 sm:py-10">
          <div className="pointer-events-none absolute -right-10 -top-16 size-64 rounded-full bg-[#E87828]/20 blur-3xl" />
          <div className="relative grid items-center gap-8 md:grid-cols-[1.2fr_0.8fr]">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/85">
                <ShieldCheck className="size-3.5" /> {rw ? "Umutekano w'amakuru yawe" : "Your data, safely backed up"}
              </span>
              <h1 className="mt-5 max-w-xl text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
                {rw ? "Amakuru yawe ahora hafi yawe." : "Your credit book, safe wherever you go."}
              </h1>
              <p className="mt-3 max-w-lg text-sm leading-6 text-white/70 sm:text-base">
                {rw
                  ? "Bika amakuru yawe kuri cloud, uyagarure igihe uhinduye telefone cyangwa ukoresha konti yawe ku kindi gikoresho."
                  : "Keep a secure copy of your credit book online. Restore it when you change phones or sign in on another device."}
              </p>
              <div className="mt-6 flex flex-wrap gap-3 text-xs font-medium text-white/75">
                <span className="inline-flex items-center gap-1.5"><LockKeyhole className="size-4 text-[#F2A66F]" /> {rw ? "Konti yawe ni iyawe" : "Private to your account"}</span>
                <span className="inline-flex items-center gap-1.5"><Smartphone className="size-4 text-[#F2A66F]" /> {rw ? "Hindura telefone" : "Restore on a new phone"}</span>
              </div>
            </div>
            <div className="relative mx-auto flex h-52 w-full max-w-xs items-center justify-center">
              <div className="absolute left-7 top-7 size-36 rounded-[28px] border border-white/10 bg-white/[0.06] rotate-[-10deg]" />
              <div className="absolute right-8 top-5 size-32 rounded-[26px] border border-[#F2A66F]/30 bg-[#E87828]/15 rotate-[9deg]" />
              <div className="relative flex size-36 flex-col items-center justify-center rounded-[28px] border border-white/15 bg-[#39312B] shadow-2xl">
                <Cloud className="size-12 text-[#F2A66F]" strokeWidth={1.5} />
                <span className="mt-2 text-[10px] font-semibold tracking-[0.18em] text-white/70">IKAYI CLOUD</span>
                <div className="absolute -right-3 -top-3 flex size-9 items-center justify-center rounded-full bg-[#78B99A] text-[#173B2B] shadow-lg"><CheckCircle2 className="size-5" /></div>
              </div>
              <div className="absolute bottom-2 left-4 rounded-2xl border border-white/10 bg-white/10 px-3 py-2 text-[11px] font-semibold text-white/80 backdrop-blur">
                <span className="flex items-center gap-1.5"><BadgeCheck className="size-3.5 text-[#F2A66F]" /> {rw ? "Bika kandi ugarure" : "Back up. Restore. Continue."}</span>
              </div>
            </div>
          </div>
        </section>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_0.9fr]">
          <section className="space-y-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#D46B26]">{rw ? "Intambwe 3 zoroshye" : "Three simple steps"}</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight">{rw ? "Tangira kubika amakuru yawe" : "Set up your cloud backup"}</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { n: "01", icon: WalletCards, title: rw ? "Hitamo gahunda" : "Choose a plan", body: rw ? "Hitamo ukwezi cyangwa umwaka." : "Pick monthly or yearly." },
                { n: "02", icon: Smartphone, title: rw ? "Ohereza amafaranga" : "Send payment", body: rw ? "Koresha Mobile Money kuri nimero yacu." : "Pay with Mobile Money to our number." },
                { n: "03", icon: CheckCircle2, title: rw ? "Emeza ubwishyu" : "Confirm payment", body: rw ? "Tugenzura ko amafaranga yageze." : "We verify that the payment arrived." },
              ].map((step) => (
                <div key={step.n} className="rounded-2xl border border-border bg-card p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold tracking-widest text-[#D46B26]">{step.n}</span>
                    <step.icon className="size-5 text-[#D46B26]" />
                  </div>
                  <h3 className="mt-4 text-sm font-bold">{step.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{step.body}</p>
                </div>
              ))}
            </div>

            <div className="rounded-3xl border border-border bg-card p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <div className="flex size-10 items-center justify-center rounded-2xl bg-[#FCEBDD] text-[#D46B26] dark:bg-orange-950/50 dark:text-orange-300"><WalletCards className="size-5" /></div>
                <div>
                  <h3 className="font-bold">{rw ? "Ohereza kuri Mobile Money" : "Send with Mobile Money"}</h3>
                  <p className="text-xs text-muted-foreground">{rw ? "Koresha nimero iri hano hepfo." : "Use the number below to make your payment."}</p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-secondary p-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-muted-foreground">{rw ? "Nimero yo kwishyuraho" : "Payment number"}</p>
                  <p className="mt-1 text-2xl font-bold tracking-[0.08em] text-foreground">079 691 9900</p>
                  <p className="mt-1 text-xs text-muted-foreground">Mobile Money · Rwanda</p>
                </div>
                <Button type="button" variant="outline" className="h-10 rounded-full border-border bg-background" onClick={() => void copyNumber()}>
                  <Copy className="size-4" /> {copied ? (rw ? "Byakoporowe" : "Copied") : (rw ? "Koporora" : "Copy number")}
                </Button>
              </div>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                {rw ? "Ohereza amafaranga kuri nimero iri hejuru. Nyuma yo kwishyura, garuka hano wuzuze amakuru y'ubwishyu." : "Send the selected amount to the number above. After paying on your phone, return here and submit your payment details."}
              </p>
            </div>
          </section>

          <aside className="space-y-4">
            <section className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{rw ? "Hitamo igiciro" : "Choose your plan"}</h2>
                <span className="rounded-full bg-[#FCEBDD] px-2.5 py-1 text-[10px] font-bold text-[#B75B1D] dark:bg-orange-950/50 dark:text-orange-300">{rw ? "Nta yandi mafaranga" : "Simple pricing"}</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setPlan("monthly")} className={`rounded-2xl border p-4 text-left transition-all ${plan === "monthly" ? "border-[#D46B26] bg-[#FFF8F2] ring-2 ring-[#D46B26]/15 dark:bg-[#3A2B22]" : "border-border bg-card dark:border-border dark:bg-card"}`}>
                  <span className="text-xs font-semibold text-muted-foreground">{rw ? "Buri kwezi" : "Monthly"}</span>
                  <span className="mt-2 block text-2xl font-bold">500 <span className="text-xs font-semibold">RWF</span></span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">{rw ? "Ukwezi 1" : "1 month"}</span>
                </button>
                <button type="button" onClick={() => setPlan("yearly")} className={`relative rounded-2xl border p-4 text-left transition-all ${plan === "yearly" ? "border-[#D46B26] bg-[#FFF8F2] ring-2 ring-[#D46B26]/15 dark:bg-[#3A2B22]" : "border-border bg-card"}`}>
                  <span className="absolute -top-2 right-3 rounded-full bg-[#2F7B5A] px-2 py-0.5 text-[9px] font-bold text-white">{rw ? "Uhendutse" : "SAVE 1,000"}</span>
                  <span className="text-xs font-semibold text-muted-foreground">{rw ? "Buri mwaka" : "Yearly"}</span>
                  <span className="mt-2 block text-2xl font-bold">5,000 <span className="text-xs font-semibold">RWF</span></span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">{rw ? "Umwaka 1" : "12 months"}</span>
                </button>
              </div>
              <p className="mt-3 rounded-xl bg-secondary px-3 py-2 text-xs text-muted-foreground">
                {rw ? "Umwaka wose ni 5.000 RWF aho kwishyura 6.000 RWF mu mezi 12." : "Yearly saves 1,000 RWF compared with paying monthly for 12 months."}
              </p>
            </section>

            <section className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
              <div className="mb-4 flex items-center gap-2">
                <div className="flex size-10 items-center justify-center rounded-2xl bg-[#E9F3ED] text-[#2F7B5A] dark:bg-emerald-950/50 dark:text-emerald-300"><ShieldCheck className="size-5" /></div>
                <div>
                  <h2 className="font-bold">{rw ? "Emeza ubwishyu" : "Confirm your payment"}</h2>
                  <p className="text-xs text-muted-foreground">{rw ? "Tuzagenzura amafaranga mbere yo gufungura cloud." : "We verify the transfer before enabling backup."}</p>
                </div>
              </div>

              {active ? (
                <div className="space-y-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="size-5" /> {rw ? "Cloud backup yawe irakora." : "Your Cloud Backup is active."}
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">{rw ? "Kora kode y'imibare 5 yo guhuza telefone yawe na konti ya Premium." : "Generate a five-digit code to link your Android phone to this Premium account."}</p>
                  {pairingCode ? (
                    <div className="rounded-xl border border-border bg-background p-3 text-center">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{rw ? "Kode yo guhuza telefone" : "Your phone pairing code"}</p>
                      <p className="my-2 font-mono text-3xl font-bold tracking-[0.3em] text-foreground">{pairingCode}</p>
                      <p className="text-[11px] text-muted-foreground">{rw ? `Ikoreshwa rimwe gusa · Igihe kirangira ${pairingExpiresAt ? new Date(pairingExpiresAt).toLocaleTimeString() : "mu minota 10"}.` : `One-time use · Expires at ${pairingExpiresAt ? new Date(pairingExpiresAt).toLocaleTimeString() : "in 10 minutes"}.`}</p>
                      <Button type="button" variant="outline" className="mt-3 h-10 rounded-full" onClick={() => void copyPairingCode()}><Copy className="size-4" />{copied ? (rw ? "Byakoporowe" : "Copied") : (rw ? "Koporora kode" : "Copy code")}</Button>
                    </div>
                  ) : null}
                  <Button type="button" disabled={generatingCode} onClick={() => void generatePairingCode()} className="h-11 w-full rounded-full bg-[#D46B26] font-bold text-white hover:bg-[#BF5C1F]">
                    {generatingCode ? (rw ? "Tegereza…" : "Generating…") : (rw ? "Kora kode y'imibare 5" : "Generate 5-digit code")}
                  </Button>
                </div>
              ) : submitted || pending ? (
                <div className="rounded-2xl bg-[#FFF7E9] p-4 dark:bg-amber-950/40">
                  <Clock3 className="mb-2 size-6 text-[#B7791F]" />
                  <h3 className="font-bold">{rw ? "Ubusabe bwoherejwe" : "Payment submitted"}</h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{rw ? "Turimo kugenzura ko amafaranga yageze. Cloud izafungurwa tumaze kwemeza." : "Your payment is waiting for manual verification. Cloud backup will activate once we confirm receipt."}</p><Button type="button" variant="outline" className="mt-3 h-10 rounded-full" onClick={() => window.location.reload()}>{rw ? "Ongera urebe uko bihagaze" : "Refresh payment status"}</Button>
                </div>
              ) : signedIn === false ? (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-secondary p-4">
                    <p className="text-sm font-semibold">{rw ? "Intambwe ya mbere: injira muri konti yawe" : "Step 1: sign in to your Ikayi account"}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{rw ? "Injira cyangwa ufungure konti hano kuri uru rubuga mbere yo gukomeza." : "Sign in or create your account here on the website before continuing."}</p>
                  </div>
                  <AuthCard onAuthed={() => { setSignedIn(true); window.location.reload(); }} />
                </div>
              ) : (
                <form className="space-y-3" onSubmit={submit}>
                  <label className="block space-y-1.5 text-xs font-semibold">
                    {rw ? "Amazina wakoresheje wishyura" : "Name used for the payment"}
                    <Input required minLength={2} maxLength={120} value={payerName} onChange={(e) => setPayerName(e.target.value)} autoComplete="name" placeholder={rw ? "Amazina yo kuri Mobile Money" : "Name on the Mobile Money payment"} className="h-11 rounded-xl text-sm" />
                  </label>
                  <label className="block space-y-1.5 text-xs font-semibold">
                    {rw ? "Nimero wakoresheje wishyura" : "Phone number used to pay"}
                    <Input required minLength={9} maxLength={24} type="tel" inputMode="tel" value={payerPhone} onChange={(e) => setPayerPhone(e.target.value)} autoComplete="tel" placeholder="07X XXX XXXX" className="h-11 rounded-xl text-sm" />
                  </label>
                  <div className="rounded-xl bg-secondary px-3 py-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{rw ? "Gahunda wahisemo" : "Selected plan"}</p>
                    <p className="mt-0.5 font-bold">{plan === "monthly" ? (rw ? "500 RWF · Buri kwezi" : "500 RWF · Monthly") : (rw ? "5.000 RWF · Buri mwaka" : "5,000 RWF · Yearly")}</p>
                  </div>
                  {error && <p role="alert" className="text-xs font-medium text-red-600">{error}</p>}
                  <Button type="submit" disabled={busy || signedIn === null} className="h-12 w-full rounded-full bg-[#D46B26] text-sm font-bold text-white hover:bg-[#BF5C1F]">
                    {busy ? (rw ? "Birimo koherezwa…" : "Submitting…") : (rw ? "Nishyuye — emeza ubwishyu" : "I've paid — confirm payment")}
                    {!busy && <ArrowRight className="size-4" />}
                  </Button>
                  <p className="text-center text-[10px] leading-4 text-muted-foreground">{rw ? "Ntituzafungura cloud kugeza tumaze kugenzura ko twakiriye amafaranga." : "Your backup is only activated after we manually verify the payment."}</p>
                </form>
              )}
              {error && <p role="alert" className="mt-3 rounded-xl bg-red-500/10 p-3 text-xs font-medium text-red-700 dark:text-red-300">{error}</p>}
            </section>
          </aside>
        </div>
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Sparkles className="size-3.5" /> Ikayi Yange · Cloud Backup</span>
          <span>{rw ? "Serivisi itangira nyuma yo kwemezwa." : "Secure backup. Human-verified payments."}</span>
        </footer>
      </main>
    </div>
  );
}
