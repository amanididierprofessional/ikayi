import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft, ArrowRight, Clock3, Copy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ensureSupabase } from "@/lib/supabase";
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

export function CloudBackupPage({ embedded = false, language, startWithRecovery = false }: { embedded?: boolean; language?: "rw" | "en"; startWithRecovery?: boolean } = {}) {
  const navigate = useNavigate();
  const { lang } = useI18n();
  const rw = (language ?? lang) === "rw";
  const [plan, setPlan] = useState<BackupPlan>("monthly");
  const [busy, setBusy] = useState(false);
  const [contactPhoneInvalid, setContactPhoneInvalid] = useState(false);
  const [receiptToken, setReceiptToken] = useState("");
  const [claimToken, setClaimToken] = useState("");
  const [claimedPin, setClaimedPin] = useState<{ pin: string; expires_at: string } | null>(null);
  const [claimError, setClaimError] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [requestingResend, setRequestingResend] = useState(false);
  const [resendError, setResendError] = useState(false);
  const [recovering, setRecovering] = useState(startWithRecovery);
  const [receiptLoaded, setReceiptLoaded] = useState(false);
  const [startingNewPlan, setStartingNewPlan] = useState(false);
  const showingReceipt = Boolean(receiptToken) && !startingNewPlan;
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
    } finally {
      setReceiptLoaded(true);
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

  useEffect(() => {
    if (embedded) return;
    const token = new URLSearchParams(window.location.hash.slice(1)).get("recover");
    if (token && /^[a-f0-9]{64}$/.test(token)) setClaimToken(token);
  }, [embedded]);

  async function claimPin() {
    if (!claimToken || claiming || claimedPin) return;
    setClaiming(true);
    setClaimError(false);
    try {
      const client = await ensureSupabase();
      if (!client) throw new Error("Cloud unavailable");
      const { data, error } = await client.rpc("claim_backup_pin_resend", { p_token: claimToken });
      if (error || !data || !/^\d{5}$/.test(data.pin) || typeof data.expires_at !== "string") throw new Error("Link unavailable");
      setClaimedPin(data);
      setClaimToken("");
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    } catch {
      setClaimError(true);
    } finally {
      setClaiming(false);
    }
  }

  async function requestInPageResend() {
    if (!receiptToken || requestingResend) return;
    setRequestingResend(true);
    setResendError(false);
    try {
      const client = await ensureSupabase();
      if (!client) throw new Error("Cloud unavailable");
      const { data, error } = await client.rpc("request_in_page_backup_pin_resend", { p_token: receiptToken });
      if (error || data !== true) throw new Error("Request unavailable");
      setReceipt({ status: "resend_pending", pin: null, expires_at: receipt?.expires_at ?? null });
    } catch {
      setResendError(true);
    } finally {
      setRequestingResend(false);
    }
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
        setStartingNewPlan(false);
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

  if (claimToken || claimedPin) {
    return (
      <main className="min-h-dvh bg-[#faf8f4] px-4 py-8 text-[#241b15]">
        <section className="mx-auto max-w-md rounded-sm border border-[#ded4ca] bg-white p-5">
          <h1 className="text-xl font-bold">{rw ? "PIN ya Cloud Backup" : "Cloud Backup PIN"}</h1>
          {claimedPin ? (
            <>
              <p className="mt-4 text-3xl font-bold tracking-widest">{claimedPin.pin}</p>
              <p className="mt-2 text-sm">{rw ? "Irangira" : "Expires"} {new Date(claimedPin.expires_at).toLocaleString(rw ? "rw-RW" : "en-RW", { timeZone: "Africa/Kigali" })}</p>
              <p className="mt-2 text-sm">{rw ? "Bika PIN yawe ahantu hizewe." : "Keep your PIN somewhere safe."}</p>
            </>
          ) : (
            <>
              <Button type="button" disabled={claiming} className="mt-4 min-h-11 rounded-sm bg-[#af3c12] text-white hover:bg-[#89300f]" onClick={() => void claimPin()}>
                {claiming ? (rw ? "Tegereza…" : "Loading…") : (rw ? "Reba PIN yawe" : "Show your PIN")}
              </Button>
              {claimError && <p role="alert" className="mt-3 text-sm text-[#a12720]">{rw ? "Iyi link ntishoboye gufungura PIN. Ongera ugerageze cyangwa usabe indi." : "This link couldn’t open your PIN. Try again or request a new link."}</p>}
            </>
          )}
        </section>
      </main>
    );
  }

  return (
    <div className={embedded ? "text-[#241b15]" : "min-h-dvh bg-[#faf8f4] text-[#241b15]"}>
      {!embedded && <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 border-b border-[#ded4ca] px-4 py-4 sm:px-6">
        <Link to="/welcome" className="flex items-center gap-2.5">
          <img src={logo} alt="" width="40" height="40" decoding="async" fetchPriority="high" className="size-10 rounded-md" />
          <span className="font-bold tracking-tight">Ikayi Yange</span>
        </Link>
        <Link to="/welcome" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5c5048] hover:text-foreground">
          <ArrowLeft className="size-4" /> {rw ? "Subira" : "Back"}
        </Link>
      </header>}

      <div className={embedded ? "" : "w-full px-4 pb-12 pt-5 sm:px-6 sm:pt-8"}>
        {!embedded && <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Cloud Backup</h1>}
        <div className={embedded ? "grid gap-3" : "mt-5 grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"}>
          {!recovering && !showingReceipt && (
            <aside className="space-y-4">
              <fieldset className="min-w-0 space-y-2">
                <legend className="mb-2 text-sm font-bold">{rw ? "Hitamo gahunda" : "Choose a plan"}</legend>
                {(["monthly", "yearly"] as const).map((option) => (
                  <label key={option} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-sm border bg-white px-3 py-2 text-sm ${plan === option ? "border-[#af3c12]" : "border-[#cfc3b8]"}`}>
                    <input type="radio" name="backup-plan" checked={plan === option} onChange={() => setPlan(option)} className="size-4 accent-[#af3c12]" />
                    <span className="font-semibold">{option === "monthly" ? (rw ? "Ishyura ukwezi" : "Pay for a month") : (rw ? "Ishyura umwaka" : "Pay for a year")}</span>
                    <span className="ml-auto shrink-0 tabular-nums">{option === "monthly" ? "500 RWF" : "5,000 RWF"}</span>
                  </label>
                ))}
              </fieldset>
              <section className="rounded-sm border border-[#ded4ca] bg-[#f1ebe3] p-3 text-sm">
                <h2 className="font-bold">{rw ? "Kode ya MoMo" : "MoMo merchant code"}</h2>
                <p className="mt-1 break-all font-mono text-lg font-bold">{testMode ? "000000" : merchantCode}</p>
                {testMode ? <p className="mt-1">{rw ? "Ni igerageza. Ntukohereze amafaranga." : "Test only. Do not send money."}</p> : (
                  <Button type="button" variant="outline" className="mt-2 min-h-11 rounded-sm bg-white text-[#241b15]" onClick={() => void copyNumber()}>
                    <Copy className="size-4" /> {copied ? (rw ? "Byakoporowe" : "Copied") : (rw ? "Koporora kode" : "Copy code")}
                  </Button>
                )}
              </section>
            </aside>
          )}
          <section id="payment-form" className={`min-w-0 rounded-sm border border-[#ded4ca] bg-white p-4 sm:p-6 ${recovering || showingReceipt ? "md:col-span-2" : ""}`}>
            <h2 className="mb-4 text-xl font-bold">
              {recovering ? (rw ? "Wibagiwe PIN? Reba ubusabe bwawe" : "Forgot PIN? Check status") : showingReceipt ? (rw ? "Ubusabe bwawe" : "Your request") : (rw ? "Emeza ko wishyuye" : "Submit payment details")}
            </h2>
            {recovering && !receiptLoaded ? (
              <p role="status">{rw ? "Turareba ubusabe bwawe…" : "Checking your request…"}</p>
            ) : recovering && !showingReceipt ? (
              <PinHelpForm rw={rw} />
            ) : showingReceipt ? (
            <div className="rounded-sm border border-[#ded4ca] bg-[#f1ebe3] p-4">
              <div role="status" aria-live="polite">
                <Clock3 aria-hidden="true" className="mb-3 size-6 text-[#B75B1D]" />
                <h4 ref={statusHeading} tabIndex={-1} className="text-lg font-bold">
                  {receiptError ? (rw ? "Ntitwashoboye kureba ubusabe" : "Could not check payment status")
                    : receipt?.status === "resend_pending" ? (rw ? "Ubusabe bwa PIN burategereje kwemezwa" : "PIN resend pending")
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
                ) : receipt?.status === "resend_pending" ? (
                  <p className="mt-2 text-sm">{rw ? "PIN yawe izongera kugaragara hano Amawi niyemeza ubusabe." : "Your PIN will reappear here after Amawi confirms your request."}</p>
                ) : receipt?.status === "pending" ? (
                  <p className="mt-2 text-sm">{rw ? "Amawi iragenzura ubwishyu bwawe. PIN izagaragara hano ubwishyu nibwemezwa. Ushobora kugaruka kuri iyi paji ukoresheje iyi browser." : "Amawi is checking your payment. Your PIN will appear here after approval. You can return to this page in the same browser."}</p>
                ) : null}
              </div>
              {receipt?.status === "verified" && !receiptError && recovering && (
                <Button type="button" disabled={requestingResend} className="mt-4 rounded-sm bg-[#af3c12] text-white" onClick={() => void requestInPageResend()}>
                  {requestingResend ? (rw ? "Tegereza…" : "Submitting…") : (rw ? "Saba kongera kubona PIN" : "Request PIN resend")}
                </Button>
              )}
              {resendError && recovering && <p role="alert" className="mt-2 text-sm text-[#a12720]">{rw ? "Ubusabe ntibwoherejwe. Ongera ugerageze." : "Could not submit the resend request. Try again."}</p>}
              {receipt?.status === "verified" && !receiptError && !recovering && (
                <Button type="button" className="mt-4 h-auto min-h-11 whitespace-normal rounded-sm bg-[#af3c12] text-white hover:bg-[#89300f]" onClick={() => {
                  retryToken.current = "";
                  requestReference.current = "";
                  setError("");
                  setStartingNewPlan(true);
                }}>
                  {rw ? "Ishyura gahunda nshya ubone PIN nshya" : "Pay for a new plan to get a new PIN"}
                </Button>
              )}
              {(receipt?.status === "rejected" || receipt?.status === "expired") && !receiptError && (
                <Button type="button" variant="outline" className="mt-4" onClick={dismissReceipt}>{rw ? "Tangira ubundi busabe" : "Start a new request"}</Button>
              )}
            </div>
          ) : (
            <form className="space-y-4" onSubmit={submit}>
              {startingNewPlan && <button type="button" disabled={busy} className="min-h-11 text-sm font-semibold underline" onClick={() => { setStartingNewPlan(false); setError(""); }}>{rw ? "Subira kuri PIN usanganywe" : "Back to your current PIN"}</button>}
              <label className="block space-y-2 text-sm font-semibold">
                {rw ? "Amazina wakoresheje wishyura" : "Name used for the payment"}
                <Input required minLength={2} maxLength={120} name="payerName" autoComplete="name" placeholder={rw ? "Amazina yo kuri Mobile Money" : "Name on the Mobile Money payment"} className="h-12 min-w-0 rounded-md border-[#cfc3b8] bg-white text-base text-[#241b15]" />
              </label>
              <label className="block space-y-2 text-sm font-semibold">
                {rw ? "Nimero wakoresheje wishyura" : "Phone number used to pay"}
                <Input required minLength={9} maxLength={24} type="tel" inputMode="tel" name="payerPhone" autoComplete="tel" placeholder="07X XXX XXXX" className="h-12 min-w-0 rounded-md border-[#cfc3b8] bg-white text-base text-[#241b15]" />
              </label>
              <label className="block space-y-2 text-sm font-semibold">
                {rw ? "Nimero twaguhamagaraho niba itandukanye n'iyo wishyuriye" : "Contact phone, if different from the payer"}
                <Input
                  name="contactPhone"
                  type="tel"
                  inputMode="numeric"
                  placeholder="07XXXXXXXX"
                  className="h-12 min-w-0 rounded-md border-[#cfc3b8] bg-white text-base text-[#241b15]"
                  aria-invalid={contactPhoneInvalid}
                  aria-describedby={contactPhoneInvalid ? "contact-phone-error" : undefined}
                  onChange={() => setContactPhoneInvalid(false)}
                />
                {contactPhoneInvalid && (
                  <span id="contact-phone-error" role="alert" className="block text-sm text-[#a12720]">
                    {rw ? "Andika nimero y’imibare 10 itangira na 07, cyangwa uyireke ubusa." : "Enter 10 digits starting with 07, or leave this field blank."}
                  </span>
                )}
              </label>
              <div className="rounded-md bg-[#f1ebe3] px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#5c5048]">{rw ? "Gahunda wahisemo" : "Selected plan"}</p>
                <p className="mt-1 font-bold">{plan === "monthly" ? (rw ? "500 RWF · Ishyura ukwezi" : "500 RWF · One month") : (rw ? "5.000 RWF · Ishyura umwaka" : "5,000 RWF · One year")}</p>
              </div>
              <Button type="submit" disabled={busy} className="h-12 w-full rounded-md bg-[#af3c12] px-3 text-sm font-bold text-white hover:bg-[#89300f]">
                {busy ? (rw ? "Birimo koherezwa…" : "Submitting…") : testMode ? (rw ? "Ohereza ubusabe bw’igerageza" : "Submit test request") : (rw ? "Nishyuye — emeza ubwishyu" : "I've paid — submit for verification")}
                {!busy && <ArrowRight className="size-4" />}
              </Button>
              <p className="text-center text-xs leading-5 text-[#5c5048]">{rw ? "Cloud ntizafungurwa kugeza tumaze kugenzura ko twakiriye amafaranga." : "Cloud Backup is activated only after a team member manually verifies the payment."}</p>
              {error && <p role="alert" className="text-sm text-[#a12720]">{error}</p>}
            </form>
          )}
            <Button type="button" variant="outline" className="mt-4 min-h-11 whitespace-normal rounded-sm bg-white text-[#241b15]" onClick={() => {
              setStartingNewPlan(false);
              setRecovering(!recovering);
            }}>
              {recovering ? (rw ? "Subira kuri Cloud Backup" : "Back to Cloud Backup") : (rw ? "Wibagiwe PIN? Reba ubusabe bwawe" : "Forgot PIN? Check status")}
            </Button>
          </section>
        </div>
      </div>
    </div>
  );
}

function PinHelpForm({ rw }: { rw: boolean }) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function submitHelp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    const data = new FormData(event.currentTarget);
    setStatus("sending");
    try {
      const client = await ensureSupabase();
      if (!client) throw new Error("Cloud unavailable");
      const { error } = await client.rpc("submit_backup_pin_help", {
        p_name: String(data.get("name") ?? "").trim(),
        p_phone: String(data.get("phone") ?? "").trim(),
      });
      if (error) throw error;
      setStatus("sent");
    } catch {
      setStatus("error");
    }
  }

  if (status === "sent") return <p role="status">{rw ? "Ubusabe bwoherejwe. Amawi izabugenzura." : "Request submitted. Amawi will review it."}</p>;

  return (
    <form className="space-y-4" onSubmit={submitHelp}>
      <label className="block space-y-2 text-sm font-semibold">
        {rw ? "Amazina yo kuri MoMo" : "MoMo account holder name"}
        <Input required minLength={2} maxLength={120} name="name" autoComplete="name" className="h-12 bg-white text-base text-[#241b15]" />
      </label>
      <label className="block space-y-2 text-sm font-semibold">
        {rw ? "Nimero wakoresheje wishyura" : "Phone number used to pay"}
        <Input required name="phone" type="tel" inputMode="numeric" autoComplete="tel" pattern="07[0-9]{8}" placeholder="07XXXXXXXX" className="h-12 bg-white text-base text-[#241b15]" />
      </label>
      <Button type="submit" disabled={status === "sending"} className="min-h-11 rounded-sm bg-[#af3c12] text-white hover:bg-[#89300f]">
        {rw ? "Ohereza ubusabe" : "Submit help request"}
      </Button>
      {status === "error" && <p role="alert" className="text-sm text-[#a12720]">{rw ? "Kohereza ubusabe byanze. Ongera ugerageze." : "Could not submit your request. Try again."}</p>}
    </form>
  );
}
