import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft, ArrowRight, CheckCircle2, Clock3, Cloud, Copy,
  LockKeyhole, ShieldCheck, Smartphone, Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { getPaymentReceipt, submitCloudBackupPayment, type BackupPlan, type PaymentReceipt } from "@/lib/cloud-backup";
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

const merchantCode = (import.meta.env["VITE_MOMO_MERCHANT_CODE"] ?? "").trim();

const receiptStorageKey = "ikayi.backupPaymentReceipt";

const testMode = !merchantCode || merchantCode === "TEST-ONLY" || merchantCode === "000000";

function CloudBackupPage() {
  const navigate = useNavigate();
  const { lang } = useI18n();
  const rw = lang === "rw";
  const [plan, setPlan] = useState<BackupPlan>("monthly");
  const [busy, setBusy] = useState(false);
  const [contactPhoneInvalid, setContactPhoneInvalid] = useState(false);
  const [receiptToken, setReceiptToken] = useState("");
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [receiptError, setReceiptError] = useState(false);
  const retryToken = useRef("");
  const requestReference = useRef("");
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (Capacitor.isNativePlatform()) void navigate({ to: "/", replace: true });
  }, [navigate]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(receiptStorageKey);
      if (saved && /^[a-f0-9]{64}$/.test(saved)) setReceiptToken(saved);
    } catch {
      // The current tab can still show the receipt when storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (!receiptToken) return;
    let cancelled = false;

    async function refreshReceipt() {
      try {
        const result = await getPaymentReceipt(receiptToken);
        if (!cancelled) {
          setReceipt(result);
          setReceiptError(!result);
        }
      } catch {
        if (!cancelled) setReceiptError(true);
      }
    }

    void refreshReceipt();
    const timer = window.setInterval(() => void refreshReceipt(), 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [receiptToken]);

  function dismissReceipt() {
    try {
      window.localStorage.removeItem(receiptStorageKey);
    } catch {
      // The receipt can still be dismissed in this tab.
    }
    retryToken.current = "";
    requestReference.current = "";
    setReceiptToken("");
    setReceipt(null);
    setReceiptError(false);
  }

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(merchantCode);
      setCopied(true);
    } catch {
      setError(rw ? "Koporora kode byanze." : "Could not copy the merchant code.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const payerPhone = String(fields.get("payerPhone") ?? "");
    const contactPhone = String(fields.get("contactPhone") ?? "").trim();
    setError("");
    const invalidContact = contactPhone !== "" && !/^07[0-9]{8}$/.test(contactPhone);
    setContactPhoneInvalid(invalidContact);
    if (invalidContact) {
      event.currentTarget.querySelector<HTMLInputElement>('[name="contactPhone"]')?.focus();
      return;
    }
    setBusy(true);
    try {
      const token = retryToken.current || Array.from(
        window.crypto.getRandomValues(new Uint8Array(32)),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("");
      retryToken.current = token;
      requestReference.current ||= `REQ-${window.crypto.randomUUID().toUpperCase()}`;
      const result = await submitCloudBackupPayment({
        payerName: String(fields.get("payerName") ?? ""),
        payerPhone,
        contactPhone: contactPhone || payerPhone,
        reference: requestReference.current,
        plan,
        token,
      });
      if (result.ok) {
        try {
          window.localStorage.setItem(receiptStorageKey, token);
        } catch {
          // Keep the receipt available in this tab.
        }
        setReceipt({ status: "pending", pin: null, expires_at: null });
        setReceiptToken(token);
        requestAnimationFrame(() => statusHeading.current?.focus());
      }
      else if (result.reason === "invalid_payment_details") {
        setError(rw ? "Reba amazina na nimero za telefone wanditse." : "Check the payer name and phone numbers.");
      } else if (result.reason === "payment_already_pending") {
        setError(rw ? "Ubu busabe buracyategereje kwemezwa." : "This payment already has a pending request.");
      } else if (result.reason === "too_many_requests") {
        setError(rw ? "Wohereje ubusabe bwinshi. Ongera ugerageze nyuma." : "Too many requests. Please try again later.");
      } else {
        setError(rw ? "Kohereza ubusabe byanze. Ongera ugerageze." : "Could not submit the request. Please try again.");
      }
    } catch {
      setError(rw ? "Kohereza ubusabe byanze. Ongera ugerageze." : "Could not submit the request. Please try again.");
    } finally {
      setBusy(false);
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
                  ? "Bika amakuru yawe kuri cloud, uyagarure igihe uhinduye telefone ukoresheje PIN yawe."
                  : "Keep a secure copy of your credit book online. Restore it when you change phones using your backup PIN."}
              </p>
              <div className="mt-6 flex flex-wrap gap-3 text-xs font-medium text-white/75">
                <span className="inline-flex items-center gap-1.5"><LockKeyhole className="size-4 text-[#F2A66F]" /> {rw ? "PIN yawe ni iyawe" : "Protected by your PIN"}</span>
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
              <button type="button" onClick={() => setPlan("monthly")} aria-pressed={plan === "monthly"} className={`rounded-2xl border p-5 text-left transition-all ${plan === "monthly" ? "border-[#D46B26] bg-white shadow-md ring-2 ring-[#D46B26]/15 dark:bg-[#3A2B22]" : "border-[#E9D8C9] bg-white/60 hover:bg-white dark:border-[#554033] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"}`}>
                <span className="text-sm font-semibold text-muted-foreground">{rw ? "Buri kwezi" : "Monthly plan"}</span>
                <span className="mt-2 block text-3xl font-extrabold tracking-tight">500 <span className="text-sm font-bold">RWF</span></span>
                <span className="mt-1 block text-xs text-muted-foreground">{rw ? "Ukwezi 1" : "One month of backup"}</span>
                {plan === "monthly" && <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#B75B1D] dark:text-[#F2A66F]"><CheckCircle2 className="size-4" />{rw ? "Wahisemo" : "Selected"}</span>}
              </button>
              <button type="button" onClick={() => setPlan("yearly")} aria-pressed={plan === "yearly"} className={`relative rounded-2xl border p-5 text-left transition-all ${plan === "yearly" ? "border-[#D46B26] bg-white shadow-md ring-2 ring-[#D46B26]/15 dark:bg-[#3A2B22]" : "border-[#E9D8C9] bg-white/60 hover:bg-white dark:border-[#554033] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"}`}>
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
                <h3 className="mt-1 text-xl font-bold">{testMode ? (rw ? "Igerageza ry’ubwishyu" : "Payment test") : (rw ? "Ohereza amafaranga kuri Mobile Money" : "Send your Mobile Money payment")}</h3>
                <p className="mt-1 text-sm leading-5 text-white/65">{testMode ? (rw ? "Ntukohereze amafaranga. Komeza wuzuze ifishi y’igerageza." : "Do not send money. Continue to the test form.") : rw ? "Ohereza amafaranga angana n'igiciro wahisemo kuri kode y'umucuruzi iri hano." : "Send the exact amount for your selected plan to the merchant code below."}</p>
              </div>
            </div>
            <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.07] p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/55">{rw ? "Kode yo kwishyuraho" : "MoMo merchant code"}</p>
                <p className="mt-2 text-3xl font-extrabold tracking-[0.08em] text-white">{testMode ? "000000" : merchantCode}</p>
                <p className="mt-1 text-xs text-white/55">Mobile Money · Rwanda</p>
                {!testMode && <p className="mt-3 text-sm font-semibold text-[#F2A66F]">{plan === "monthly" ? "500 RWF" : "5,000 RWF"} <span className="font-normal text-white/60">{rw ? "ugomba kohereza" : "to send"}</span></p>}
              </div>
              {!testMode && <Button type="button" variant="outline" className="h-11 shrink-0 rounded-full border-white/20 bg-white text-[#29231F] hover:bg-[#F7EDE5]" onClick={() => void copyNumber()}>
                <Copy className="size-4" /> {copied ? (rw ? "Byakoporowe" : "Copied") : (rw ? "Koporora kode" : "Copy merchant code")}
              </Button>}
            </div>
            {!testMode && <p className="mt-4 text-xs leading-5 text-white/55">{rw ? "Umaze kwishyura, subira ku rubuga ukomeze intambwe ya gatatu." : "After completing the transfer on your phone, return here and continue to step three."}</p>}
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
              {receiptToken ? (
                <div className="rounded-xl border border-border bg-secondary p-5">
                  <div role="status" aria-live="polite">
                    <Clock3 aria-hidden="true" className="mb-3 size-6 text-[#B75B1D] dark:text-[#F2A66F]" />
                    <h4 ref={statusHeading} tabIndex={-1} className="text-lg font-bold">
                      {receiptError ? (rw ? "Ntitwashoboye kureba ubusabe" : "Could not check payment status")
                        : receipt?.status === "verified" ? (rw ? "Ubwishyu bwemejwe" : "Payment approved")
                        : receipt?.status === "rejected" ? (rw ? "Ubwishyu ntibwemejwe" : "Payment was not approved")
                        : receipt?.status === "expired" ? (rw ? "Gahunda yararangiye" : "Plan expired")
                        : receipt ? (rw ? "Biracyategereje kwemezwa" : "Pending approval")
                        : (rw ? "Turareba ubusabe bwawe…" : "Checking your payment…")}
                    </h4>
                    {receiptError ? (
                      <p className="mt-2 text-sm">{rw ? "Turongera kugerageza mu kanya." : "We’ll retry automatically in a moment."}</p>
                    ) : receipt?.status === "verified" && receipt.pin ? (
                      <>
                        <p className="mt-3 text-sm">{rw ? "PIN yawe y’imibare 5" : "Your five-digit backup PIN"}</p>
                        <p className="font-mono text-3xl font-bold tracking-widest">{receipt.pin}</p>
                        {receipt.expires_at && <p className="mt-2 text-sm">{rw ? "Irangira" : "Expires"} {new Date(receipt.expires_at).toLocaleString(rw ? "rw-RW" : "en-RW", { timeZone: "Africa/Kigali" })}</p>}
                        <p className="mt-2 text-sm">{rw ? "Bika PIN yawe ahantu hizewe." : "Keep your PIN somewhere safe."}</p>
                      </>
                    ) : receipt?.status === "pending" ? (
                      <p className="mt-2 text-sm">{rw ? "Amawi iragenzura ubwishyu bwawe. PIN izagaragara hano ubwishyu nibwemezwa. Ushobora kugaruka kuri iyi paji ukoresheje iyi browser." : "Amawi is checking your payment. Your PIN will appear here after approval. You can return to this page in the same browser."}</p>
                    ) : null}
                  </div>
                  {(receipt?.status === "rejected" || receipt?.status === "expired") && !receiptError && (
                    <Button type="button" variant="outline" className="mt-4" onClick={dismissReceipt}>{rw ? "Tangira ubundi busabe" : "Start a new request"}</Button>
                  )}
                </div>
              ) : (
                <form className="space-y-4" onSubmit={submit}>
                  <label className="block space-y-2 text-sm font-semibold">
                    {rw ? "Amazina wakoresheje wishyura" : "Name used for the payment"}
                    <Input required minLength={2} maxLength={120} name="payerName" autoComplete="name" placeholder={rw ? "Amazina yo kuri Mobile Money" : "Name on the Mobile Money payment"} className="h-12 rounded-xl text-sm" />
                  </label>
                  <label className="block space-y-2 text-sm font-semibold">
                    {rw ? "Nimero wakoresheje wishyura" : "Phone number used to pay"}
                    <Input required minLength={9} maxLength={24} type="tel" inputMode="tel" name="payerPhone" autoComplete="tel" placeholder="07X XXX XXXX" className="h-12 rounded-xl text-sm" />
                  </label>
                  <label className="block space-y-2 text-sm font-semibold">
                    {rw ? "Nimero twaguhamagaraho niba itandukanye n'iyo wishyuriye" : "Contact phone, if different from the payer"}
                    <Input
                      name="contactPhone"
                      type="tel"
                      inputMode="numeric"
                      placeholder="07XXXXXXXX"
                      className="h-12 rounded-xl text-sm"
                      aria-invalid={contactPhoneInvalid}
                      aria-describedby={contactPhoneInvalid ? "contact-phone-error" : undefined}
                      onChange={() => setContactPhoneInvalid(false)}
                    />
                    {contactPhoneInvalid && (
                      <span id="contact-phone-error" role="alert" className="block text-sm text-destructive">
                        {rw ? "Andika nimero y’imibare 10 itangira na 07, cyangwa uyireke ubusa." : "Enter 10 digits starting with 07, or leave this field blank."}
                      </span>
                    )}
                  </label>
                  <div className="rounded-xl bg-secondary px-4 py-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{rw ? "Gahunda wahisemo" : "Selected plan"}</p>
                    <p className="mt-1 font-bold">{plan === "monthly" ? (rw ? "500 RWF · Buri kwezi" : "500 RWF · Monthly") : (rw ? "5.000 RWF · Buri mwaka" : "5,000 RWF · Yearly")}</p>
                  </div>
                  <Button type="submit" disabled={busy} className="h-12 w-full rounded-full bg-[#D46B26] text-sm font-bold text-white hover:bg-[#BF5C1F]">
                    {busy ? (rw ? "Birimo koherezwa…" : "Submitting…") : testMode ? (rw ? "Ohereza ubusabe bw’igerageza" : "Submit test request") : (rw ? "Nishyuye — emeza ubwishyu" : "I've paid — submit for verification")}
                    {!busy && <ArrowRight className="size-4" />}
                  </Button>
                  <p className="text-center text-xs leading-5 text-muted-foreground">{rw ? "Cloud ntizafungurwa kugeza tumaze kugenzura ko twakiriye amafaranga." : "Cloud Backup is activated only after a team member manually verifies the payment."}</p>
                  {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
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
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{rw ? "Amawi igenzura ubwishyu. PIN y’imibare 5 izagaragara kuri iyi paji." : "After Amawi verifies your payment, your five-digit backup PIN appears on this page."}</p>
              </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-white/80 p-4 dark:bg-white/[0.05]"><ShieldCheck className="mb-2 size-5 text-[#2F7B5A] dark:text-emerald-300" /><p className="text-xs font-bold">{rw ? "Kugenzura intoki" : "Manual review"}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{rw ? "Nta kwemeza kwikora." : "No automatic payment approval."}</p></div>
              <div className="rounded-2xl bg-white/80 p-4 dark:bg-white/[0.05]"><LockKeyhole className="mb-2 size-5 text-[#2F7B5A] dark:text-emerald-300" /><p className="text-xs font-bold">{rw ? "PIN yawe" : "Your backup PIN"}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{rw ? "Imibare 5, ikoreshwa mu kwezi cyangwa mu mwaka wishyuye." : "Five digits, valid for the month or year you paid for."}</p></div>
              <div className="rounded-2xl bg-white/80 p-4 dark:bg-white/[0.05]"><Smartphone className="mb-2 size-5 text-[#2F7B5A] dark:text-emerald-300" /><p className="text-xs font-bold">{rw ? "Hindura igikoresho" : "Move devices"}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{rw ? "Huza telefone nshya." : "Link a replacement phone."}</p></div>
            </div>
          </section>
        </div>


        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Sparkles className="size-3.5" /> Ikayi Yange · Cloud Backup</span>
          <span>{rw ? "Serivisi itangira nyuma yo kwemezwa." : "Secure backup. Human-verified payments."}</span>
        </footer>
      </main>
    </div>
  );
}
