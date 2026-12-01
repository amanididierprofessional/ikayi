import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft, ArrowRight, BadgeCheck, CheckCircle2, Clock3, Cloud, Copy,
  LockKeyhole, ShieldCheck, Smartphone, Sparkles, WalletCards,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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
      <header className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
        <Link to="/welcome" className="flex items-center gap-2.5">
          <img src={logo} alt="" width="40" height="40" decoding="async" fetchPriority="high" className="size-10 rounded-xl" />
          <span className="font-bold tracking-tight">Ikayi Yange</span>
        </Link>
        <Link to="/welcome" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> {rw ? "Subira" : "Back"}
        </Link>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-16 pt-3 sm:px-6 sm:pt-7">
        <section className="relative overflow-hidden rounded-[30px] bg-[#29231F] px-6 py-8 text-white shadow-xl sm:px-10 sm:py-10">
          <div className="pointer-events-none absolute -right-10 -top-16 size-64 rounded-full bg-[#E87828]/20 blur-3xl" />
          <div className="relative grid items-center gap-7 md:grid-cols-[1.2fr_0.8fr]">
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
            <div className="relative mx-auto flex h-48 w-full max-w-xs items-center justify-center">
              <div className="absolute left-7 top-7 size-36 rotate-[-10deg] rounded-[28px] border border-white/10 bg-white/[0.06]" />
              <div className="absolute right-8 top-5 size-32 rotate-[9deg] rounded-[26px] border border-[#F2A66F]/30 bg-[#E87828]/15" />
              <div className="relative flex size-36 flex-col items-center justify-center rounded-[28px] border border-white/15 bg-[#39312B] shadow-2xl">
                <Cloud className="size-12 text-[#F2A66F]" strokeWidth={1.5} />
                <span className="mt-2 text-[10px] font-semibold tracking-[0.18em] text-white/70">IKAYI CLOUD</span>
                <div className="absolute -right-3 -top-3 flex size-9 items-center justify-center rounded-full bg-[#78B99A] text-[#173B2B] shadow-lg"><CheckCircle2 className="size-5" /></div>
              </div>
            </div>
          </div>
        </section>

        <div className="mt-9">
          <div className="mb-6">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#D46B26]">{rw ? "Uko utangira" : "Your setup journey"}</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{rw ? "Intambwe imwe imwe" : "A clear step-by-step setup"}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{rw ? "Kurikirana izi ntambwe uko zikurikirana. Buri ntambwe ifite umwanya wayo kugira ngo wishyure kandi wemeze neza." : "Follow each stage in order. Every step has its own space, so you can complete it without a crowded checkout screen."}</p>
          </div>

          <section className="overflow-hidden rounded-[28px] border border-[#E9D8C9] bg-[#FFF8F2] p-5 shadow-sm dark:border-[#554033] dark:bg-[#241F1B] sm:p-7">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#E87828] text-sm font-extrabold text-white shadow-sm">01</span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#B75B1D] dark:text-[#F2A66F]">{rw ? "Intambwe ya mbere" : "Step one"}</p>
                <h3 className="mt-1 text-xl font-bold">{rw ? "Hitamo gahunda yawe" : "Choose your backup plan"}</h3>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">{rw ? "Hitamo igihe ushaka gukoresha Cloud Backup." : "Choose how long you want Cloud Backup for."}</p>
              </div>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setPlan("monthly")} aria-pressed={plan === "monthly"} className={\`rounded-2xl border p-5 text-left transition-all \${plan === "monthly" ? "border-[#D46B26] bg-white shadow-md ring-2 ring-[#D46B26]/15 dark:bg-[#3A2B22]" : "border-[#E9D8C9] bg-white/60 hover:bg-white dark:border-[#554033] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"}\`}>
                <span className="text-sm font-semibold text-muted-foreground">{rw ? "Buri kwezi" : "Monthly plan"}</span>
                <span className="mt-2 block text-3xl font-extrabold tracking-tight">500 <span className="text-sm font-bold">RWF</span></span>
                <span className="mt-1 block text-xs text-muted-foreground">{rw ? "Ukwezi 1" : "One month of backup"}</span>
                {plan === "monthly" && <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#B75B1D] dark:text-[#F2A66F]"><CheckCircle2 className="size-4" />{rw ? "Wahisemo" : "Selected"}</span>}
              </button>
              <button type="button" onClick={() => setPlan("yearly")} aria-pressed={plan === "yearly"} className={\`relative rounded-2xl border p-5 text-left transition-all \${plan === "yearly" ? "border-[#D46B26] bg-white shadow-md ring-2 ring-[#D46B26]/15 dark:bg-[#3A2B22]" : "border-[#E9D8C9] bg-white/60 hover:bg-white dark:border-[#554033] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"}\`}>
                <span className="absolute right-4 top-4 rounded-full bg-[#2F7B5A] px-2.5 py-1 text-[9px] font-extrabold tracking-wide text-white">{rw ? "UHENDUTSE" : "SAVE 1,000 RWF"}</span>
                <span className="text-sm font-semibold text-muted-foreground">{rw ? "Buri mwaka" : "Yearly plan"}</span>
                <span className="mt-2 block text-3xl font-extrabold tracking-tight">5,000 <span className="text-sm font-bold">RWF</span></span>
                <span className="mt-1 block text-xs text-muted-foreground">{rw ? "Umwaka 1" : "Twelve months of backup"}</span>
                {plan === "yearly" && <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#B75B1D] dark:text-[#F2A66F]"><CheckCircle2 className="size-4" />{rw ? "Wahisemo" : "Selected"}</span>}
              </button>
            </div>
            <p className="mt-4 rounded-xl bg-white/70 px-4 py-3 text-xs leading-5 text-muted-foreground dark:bg-white/[0.05]">
              {rw ? "Umwaka wose ni 5.000 RWF aho kwishyura 6.000 RWF mu mezi 12." : "The yearly plan costs 5,000 RWF instead of 6,000 RWF across twelve monthly payments."}
            </p>
          </section>

          <section className="mt-5 overflow-hidden rounded-[28px] bg-[#29231F] p-5 text-white shadow-sm sm:p-7">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/10 text-sm font-extrabold text-[#F2A66F]">02</span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F2A66F]">{rw ? "Intambwe ya kabiri" : "Step two"}</p>
                <h3 className="mt-1 text-xl font-bold">{rw ? "Ohereza amafaranga kuri Mobile Money" : "Send your Mobile Money payment"}</h3>
                <p className="mt-1 text-sm leading-5 text-white/65">{rw ? "Ohereza amafaranga angana n'igiciro wahisemo kuri nimero iri hano." : "Send the exact amount for your selected plan to the number below."}</p>
              </div>
            </div>
            <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.07] p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/55">{rw ? "Nimero yo kwishyuraho" : "Mobile Money payment number"}</p>
                <p className="mt-2 text-3xl font-extrabold tracking-[0.08em] text-white">079 691 9900</p>
                <p className="mt-1 text-xs text-white/55">Mobile Money · Rwanda</p>
                <p className="mt-3 text-sm font-semibold text-[#F2A66F]">{plan === "monthly" ? "500 RWF" : "5,000 RWF"} <span className="font-normal text-white/60">{rw ? "ugomba kohereza" : "to send"}</span></p>
              </div>
              <Button type="button" variant="outline" className="h-11 shrink-0 rounded-full border-white/20 bg-white text-[#29231F] hover:bg-[#F7EDE5]" onClick={() => void copyNumber()}>
                <Copy className="size-4" /> {copied ? (rw ? "Byakoporowe" : "Copied") : (rw ? "Koporora nimero" : "Copy payment number")}
              </Button>
            </div>
            <p className="mt-4 text-xs leading-5 text-white/55">{rw ? "Umaze kwishyura, subira ku rubuga ukomeze intambwe ya gatatu." : "After completing the transfer on your phone, return here and continue to step three."}</p>
          </section>

          <section className="mt-5 overflow-hidden rounded-[28px] border border-border bg-card p-5 shadow-sm sm:p-7">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#E9F3ED] text-sm font-extrabold text-[#2F7B5A] dark:bg-emerald-950/60 dark:text-emerald-300">03</span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#2F7B5A] dark:text-emerald-300">{rw ? "Intambwe ya gatatu" : "Step three"}</p>
                <h3 className="mt-1 text-xl font-bold">{rw ? "Emeza ko wishyuye" : "Submit your payment details"}</h3>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">{rw ? "Tumenyeshe amazina na nimero wakoresheje kugira ngo tugenzure ubwishyu." : "Tell us the name and phone number used for the transfer so our team can verify it."}</p>
              </div>
            </div>

            <div className="mt-6">
              {active ? (
                <div className="space-y-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-5">
                  <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="size-5" /> {rw ? "Cloud Backup yawe irakora." : "Your Cloud Backup is active."}
                  </div>
                  <p className="text-sm leading-6 text-muted-foreground">{rw ? "Kora kode y'imibare 5 yo guhuza telefone yawe na konti ya Premium." : "Generate a five-digit code to link your Android phone to this Premium account."}</p>
                  {pairingCode ? (
                    <div className="rounded-xl border border-border bg-background p-4 text-center">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{rw ? "Kode yo guhuza telefone" : "Your phone pairing code"}</p>
                      <p className="my-3 font-mono text-4xl font-bold tracking-[0.35em] text-foreground">{pairingCode}</p>
                      <p className="text-xs text-muted-foreground">{rw ? \`Ikoreshwa rimwe gusa · Igihe kirangira \${pairingExpiresAt ? new Date(pairingExpiresAt).toLocaleTimeString() : "mu minota 10"}.\` : \`One-time use · Expires at \${pairingExpiresAt ? new Date(pairingExpiresAt).toLocaleTimeString() : "in 10 minutes"}.\`}</p>
                      <Button type="button" variant="outline" className="mt-4 h-10 rounded-full" onClick={() => void copyPairingCode()}><Copy className="size-4" />{copied ? (rw ? "Byakoporowe" : "Copied") : (rw ? "Koporora kode" : "Copy code")}</Button>
                    </div>
                  ) : null}
                  <Button type="button" disabled={generatingCode} onClick={() => void generatePairingCode()} className="h-12 w-full rounded-full bg-[#D46B26] font-bold text-white hover:bg-[#BF5C1F]">
                    {generatingCode ? (rw ? "Tegereza…" : "Generating…") : (rw ? "Kora kode y'imibare 5" : "Generate 5-digit code")}
                  </Button>
                </div>
              ) : submitted || pending ? (
                <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-5">
                  <Clock3 className="mb-3 size-7 text-amber-600 dark:text-amber-300" />
                  <h4 className="font-bold">{rw ? "Ubusabe bwoherejwe" : "Payment submitted for review"}</h4>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{rw ? "Turimo kugenzura ko amafaranga yageze. Cloud izafungurwa tumaze kwemeza." : "Your payment is waiting for manual verification. Cloud Backup will activate once we confirm receipt."}</p>
                  <Button type="button" variant="outline" className="mt-4 h-11 rounded-full" onClick={() => window.location.reload()}>{rw ? "Ongera urebe uko bihagaze" : "Refresh payment status"}</Button>
                </div>
              ) : signedIn === false ? (
                <div className="rounded-2xl border border-dashed border-border bg-secondary/60 p-5">
                  <div className="flex items-center gap-3">
                    <LockKeyhole className="size-5 shrink-0 text-muted-foreground" />
                    <div>
                      <h4 className="font-bold">{rw ? "Kwinjira kuri uru rubuga byahagaritswe by'agateganyo" : "Website sign-in is temporarily paused"}</h4>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">{rw ? "Turimo gutegura kongera gufungura konti. Ubu ushobora gusoma intambwe zo kwishyura, ariko kohereza ubusabe bisaba konti yemejwe." : "We are temporarily hiding the website login and account-creation form while this flow is being prepared. You can review the payment steps, but submitting a payment still requires an authenticated Ikayi account."}</p>
                    </div>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-background px-3 py-2 text-xs font-semibold text-muted-foreground"><Clock3 className="size-3.5" />{rw ? "Konti zizongera gufungurwa nyuma" : "Account access will return later"}</div>
                </div>
              ) : (
                <form className="space-y-4" onSubmit={submit}>
                  <label className="block space-y-2 text-sm font-semibold">
                    {rw ? "Amazina wakoresheje wishyura" : "Name used for the payment"}
                    <Input required minLength={2} maxLength={120} value={payerName} onChange={(e) => setPayerName(e.target.value)} autoComplete="name" placeholder={rw ? "Amazina yo kuri Mobile Money" : "Name on the Mobile Money payment"} className="h-12 rounded-xl text-sm" />
                  </label>
                  <label className="block space-y-2 text-sm font-semibold">
                    {rw ? "Nimero wakoresheje wishyura" : "Phone number used to pay"}
                    <Input required minLength={9} maxLength={24} type="tel" inputMode="tel" value={payerPhone} onChange={(e) => setPayerPhone(e.target.value)} autoComplete="tel" placeholder="07X XXX XXXX" className="h-12 rounded-xl text-sm" />
                  </label>
                  <div className="rounded-xl bg-secondary px-4 py-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{rw ? "Gahunda wahisemo" : "Selected plan"}</p>
                    <p className="mt-1 font-bold">{plan === "monthly" ? (rw ? "500 RWF · Buri kwezi" : "500 RWF · Monthly") : (rw ? "5.000 RWF · Buri mwaka" : "5,000 RWF · Yearly")}</p>
                  </div>
                  <Button type="submit" disabled={busy || signedIn === null} className="h-12 w-full rounded-full bg-[#D46B26] text-sm font-bold text-white hover:bg-[#BF5C1F]">
                    {busy ? (rw ? "Birimo koherezwa…" : "Submitting…") : (rw ? "Nishyuye — emeza ubwishyu" : "I've paid — submit for verification")}
                    {!busy && <ArrowRight className="size-4" />}
                  </Button>
                  <p className="text-center text-xs leading-5 text-muted-foreground">{rw ? "Cloud ntizafungurwa kugeza tumaze kugenzura ko twakiriye amafaranga." : "Cloud Backup is activated only after a team member manually verifies the payment."}</p>
                </form>
              )}
            </div>
          </section>

          <section className="mt-5 rounded-[28px] border border-[#D9E9DF] bg-[#F0F7F2] p-5 dark:border-[#315341] dark:bg-[#1D2B23] sm:p-7">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#2F7B5A] text-sm font-extrabold text-white">04</span>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#2F7B5A] dark:text-emerald-300">{rw ? "Intambwe ya nyuma" : "Final step"}</p>
                <h3 className="mt-1 text-xl font-bold">{rw ? "Tegereza kwemezwa, hanyuma uhuze telefone" : "Get verified, then link your phone"}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{rw ? "Ubusabe busuzumwa n'umuntu. Iyo bwemejwe, konti yawe ifungurirwa Cloud Backup kandi ushobora gukora kode yo guhuza telefone." : "Every payment is checked by a person. Once approved, Cloud Backup is enabled for your account and you can generate a secure five-digit phone-pairing code."}</p>
              </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-white/80 p-4 dark:bg-white/[0.05]"><ShieldCheck className="mb-2 size-5 text-[#2F7B5A] dark:text-emerald-300" /><p className="text-xs font-bold">{rw ? "Kugenzura intoki" : "Manual review"}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{rw ? "Nta kwemeza kwikora." : "No automatic payment approval."}</p></div>
              <div className="rounded-2xl bg-white/80 p-4 dark:bg-white/[0.05]"><LockKeyhole className="mb-2 size-5 text-[#2F7B5A] dark:text-emerald-300" /><p className="text-xs font-bold">{rw ? "Kode y'igihe gito" : "Temporary code"}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{rw ? "Imibare 5, ikoreshwa rimwe." : "Five digits, single use."}</p></div>
              <div className="rounded-2xl bg-white/80 p-4 dark:bg-white/[0.05]"><Smartphone className="mb-2 size-5 text-[#2F7B5A] dark:text-emerald-300" /><p className="text-xs font-bold">{rw ? "Hindura igikoresho" : "Move devices"}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{rw ? "Huza telefone nshya." : "Link a replacement phone."}</p></div>
            </div>
          </section>
        </div>

        {error && <p role="alert" className="mt-5 rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm font-medium text-red-700 dark:text-red-300">{error}</p>}

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Sparkles className="size-3.5" /> Ikayi Yange · Cloud Backup</span>
          <span>{rw ? "Serivisi itangira nyuma yo kwemezwa." : "Secure backup. Human-verified payments."}</span>
        </footer>
      </main>
    </div>
  );
}
