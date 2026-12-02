import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ChevronDown,
  Plus,
  Search,
  Trash2,
  MessageCircle,
  MessageSquare,
  X,
  CalendarDays,
  WalletCards,
  Cloud,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from "@/components/ui/drawer";
import {
  db,
  summarize,
  fmt,
  addPerson,
  addDebt,
  pay,
  deletePerson,
  recordCreditOperation,
  type Party,
  type PartyKind,
} from "@/lib/credit-db";
import { useI18n, reminderText } from "@/lib/i18n";
import { DeadlinePicker, isoToDueDays } from "@/components/ikayi/DeadlinePicker";
import { fullSync } from "@/lib/sync";
import { downloadCreditReport } from "@/lib/credit-report";
import { maybeSendUsage, trackAction } from "@/lib/usage";

type FormKind = "person" | "debt" | "payment" | "edit";

export function CreditBook({ kind }: { kind: PartyKind }) {
  const { t, lang } = useI18n();
  const rw = lang === "rw";
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [history, setHistory] = useState(false);
  const [form, setForm] = useState<{ type: FormKind; party?: Party; balance?: number } | null>(null);
  const [removing, setRemoving] = useState<Party | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  const parties = useLiveQuery(() => db.parties.where("kind").equals(kind).toArray(), [kind]);
  const debts = useLiveQuery(() => db.debts.toArray(), []);
  const payments = useLiveQuery(() => db.payments.toArray(), []);
  const activityCountRow = useLiveQuery(() => db.settings.get("credit-activity-count"), []);
  const nudgeDismissedRow = useLiveQuery(() => db.settings.get("cloud-backup-nudge-dismissed"), []);
  const showCloudNudge = Number(activityCountRow?.value ?? "0") >= 10 && nudgeDismissedRow?.value !== "1";

  const data = useMemo(() => {
    if (!parties || !debts || !payments) return undefined;
    return summarize(parties, debts, payments);
  }, [parties, debts, payments]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    if (!q) return data;
    return data.filter(
      (r) =>
        r.p.name.toLowerCase().includes(q) ||
        (digits && r.p.phone.replace(/\D/g, "").includes(digits)) ||
        r.debts.some((d) => d.description?.toLowerCase().includes(q)),
    );
  }, [data, query]);

  const total = useMemo(() => filtered.reduce((n, r) => n + r.balance, 0), [filtered]);

  const reminder = (party: Party, balance: number, via: "wa" | "sms") => {
    const phone = party.phone.replace(/\D/g, "").replace(/^0/, "250");
    const text = encodeURIComponent(reminderText(lang, party.name, fmt(balance), "Ikayi Yange"));
    window.open(
      via === "wa" ? `https://wa.me/${phone}?text=${text}` : `sms:+${phone}?body=${text}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t(kind === "customer" ? "owesMe" : "iOwe")}</h2>
        <Button type="button" variant="default" size="icon" className="size-11 shrink-0 rounded-full bg-[#E87828] text-white shadow-sm hover:bg-[#D9651C]" disabled={exporting} aria-label={rw ? "Manura raporo ya PDF" : "Download PDF report"} title={rw ? "Manura PDF" : "Download PDF"} onClick={async () => {
          setExporting(true);
          try {
            await downloadCreditReport(kind, lang);
            toast.success(rw ? "Raporo ya PDF yiteguye kubikwa cyangwa koherezwa" : "PDF ready to save or share");
          } catch (error) {
            console.error(error);
            toast.error(rw ? "Raporo ntiyashoboye gukorwa" : "Could not create the PDF report");
          } finally {
            setExporting(false);
          }
        }}>
          <Download className="size-5" />
        </Button>
      </div>

      {showCloudNudge && (
        <section className="animate-in fade-in slide-in-from-top-2 duration-500 rounded-2xl bg-[#E87828] p-3.5 text-white shadow-sm" role="status">
          <div className="flex items-start gap-3">
            <Cloud className="mt-0.5 size-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">{rw ? "Kurinda amakuru yawe" : "Keep your credit book safe"}</p>
              <p className="mt-1 text-xs leading-5 text-white/95">{rw ? "Ikayi Yange ifite serivisi ya Cloud Backup igufasha kubika no kugarura amakuru yawe igihe uhinduye telefone. Ushaka iyi serivisi? Wasanga ibisobanuro ku rubuga rwacu: Ikayi Yange." : "Ikayi Yange offers Cloud Backup to help you save and restore your records when you change phones. Want this service? Find out more on our website: Ikayi Yange."}</p>
            </div>
            <button type="button" aria-label={rw ? "Funga" : "Dismiss"} className="rounded-full p-1 text-white/90 transition hover:bg-white/15" onClick={() => void db.settings.put({ key: "cloud-backup-nudge-dismissed", value: "1" })}><X className="size-4" /></button>
          </div>
        </section>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-4 size-4 text-muted-foreground" />
        <Input
          aria-label={rw ? "Shakisha umuntu" : "Search people"}
          placeholder={rw ? "Shakisha izina cyangwa telefone…" : "Search name or phone…"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-12 rounded-xl bg-card pl-10 pr-10"
        />
        {query && (
          <Button variant="ghost" size="icon" className="absolute right-1 top-1.5 rounded-full" aria-label={rw ? "Siba" : "Clear search"} onClick={() => setQuery("")}>
            <X />
          </Button>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl bg-ink p-4 text-ink-foreground shadow-card">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-foreground/70">
            {query ? (rw ? `Ibisubizo (${filtered.length})` : `Results (${filtered.length})`) : t("total")}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight">{fmt(total)}</p>
        </div>
        <div
          aria-hidden="true"
          className="relative flex size-[68px] shrink-0 items-center justify-center rounded-2xl bg-white/10"
        >
          <span className="absolute right-3 top-3 size-2 rounded-full bg-primary" />
          <WalletCards className="size-9 text-ink-foreground/90" strokeWidth={1.6} />
        </div>
      </div>

      {data === undefined ? (
        <p className="py-12 text-center text-sm text-muted-foreground" role="status">{rw ? "Tegereza…" : "Loading…"}</p>
      ) : filtered.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">{t("noItems")}</p>
      ) : (
        <ul className="space-y-2">
          {filtered.map((r) => {
            const open = openId === r.p.id;
            const txs = [
              ...r.debts.map((d) => ({
                key: `d-${d.id}`,
                kind: "debt" as const,
                label: d.description || t("addDebtLbl"),
                amount: d.amount,
                at: d.createdAt,
                extra: d.dueDays ? ` · ${d.dueDays} ${t("days")}` : "",
              })),
              ...r.payments.map((p) => ({
                key: `p-${p.id}`,
                kind: "payment" as const,
                label: rw ? "Ubwishyu" : "Payment",
                amount: p.amount,
                at: p.createdAt,
                extra: "",
              })),
            ].sort((a, b) => a.at - b.at);
            const shown = history && openId === r.p.id ? txs : txs.slice(-4);
            const toggle = () => { setOpenId(open ? null : r.p.id); setHistory(false); };
            return (
              <li key={r.p.id} className="cursor-pointer rounded-2xl bg-card p-3 shadow-card"
                onClick={(event) => {
                  if (event.target instanceof Element && !event.target.closest("button, a, input")) toggle();
                }}>
                <Button type="button" variant="ghost"
                  className="h-auto w-full justify-start gap-3 p-0 text-left hover:bg-transparent"
                  aria-label={r.p.name} aria-expanded={open} aria-controls={open ? `record-${r.p.id}` : undefined}
                  onClick={toggle}>
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-base font-bold text-accent-foreground">
                    {r.p.name[0]?.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{r.p.name}</span>
                    <span className="block whitespace-normal text-[11px] font-normal text-muted-foreground">
                      {r.p.phone || "—"} · {Math.floor((Date.now() - r.oldest) / 86400000)} {t("days")}
                      {r.overdue && <span className="ml-1 text-destructive"> · {t("overdue")}</span>}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-primary">{fmt(r.balance)}</span>
                  <ChevronDown aria-hidden="true" className={`size-4 shrink-0 text-muted-foreground ${open ? "rotate-180" : ""}`} />
                </Button>
                {open && (
                  <div id={`record-${r.p.id}`} className="mt-3 space-y-3 border-t pt-3">
                    <ul className="space-y-2">
                      {shown.map((tx) => (
                        <li key={tx.key} className="flex justify-between gap-3 text-sm">
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{tx.label}</span>
                            <span className="text-[11px] text-muted-foreground">
                              {new Date(tx.at).toLocaleDateString("en-GB")}
                              {tx.extra}
                            </span>
                          </span>
                          <span className={`shrink-0 font-semibold tabular-nums ${tx.kind === "payment" ? "text-emerald-600" : "text-primary"}`}>
                            {tx.kind === "payment" ? "−" : "+"}
                            {fmt(tx.amount)}
                          </span>
                        </li>
                      ))}
                      {shown.length === 0 && (
                        <li className="text-center text-xs text-muted-foreground">{rw ? "Nta mateka" : "No transactions yet"}</li>
                      )}
                    </ul>
                    {txs.length > 4 && (
                      <Button variant="ghost" className="h-9 w-full rounded-full text-xs" onClick={() => setHistory((h) => !h)}>
                        {history ? (rw ? "Hisha amateka" : "Hide history") : (rw ? "Reba amateka yose" : "Show full history")}
                      </Button>
                    )}
                    <div className="flex gap-2">
                      <Button className="h-11 min-w-0 flex-1 rounded-full px-2 text-xs" onClick={() => setForm({ type: "payment", party: r.p, balance: r.balance })}>{t("recordPayment")}</Button>
                      <Button variant="outline" className="h-11 min-w-0 flex-1 rounded-full px-2 text-xs" onClick={() => setForm({ type: "debt", party: r.p })}>{t("addDebtLbl")}</Button>
                      <Button variant="ghost" size="icon" className="h-11 shrink-0 rounded-full text-destructive" title={rw ? "Siba umuntu" : "Delete person"} aria-label={rw ? "Siba umuntu" : "Delete person"} onClick={() => setRemoving(r.p)}><Trash2 /></Button>
                    </div>
                    <Button type="button" variant="ghost" className="h-9 w-full rounded-full text-xs"
                      onClick={() => setForm({ type: "edit", party: r.p })}>
                      {t("edit")}
                    </Button>
                    {kind === "customer" && r.p.phone && (
                      <div className="flex gap-2">
                        <Button type="button" variant="outline" className="h-11 flex-1 rounded-full border-success/40 text-success hover:bg-success/10" onClick={() => reminder(r.p, r.balance, "wa")}><MessageCircle className="size-4" />WhatsApp</Button>
                        <Button type="button" variant="outline" className="h-11 flex-1 rounded-full" onClick={() => reminder(r.p, r.balance, "sms")}><MessageSquare className="size-4" />SMS</Button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Drawer open={!!form} repositionInputs={false} onOpenChange={(o) => !o && setForm(null)}>
        <DrawerContent data-credit-form-drawer className="ikayi-credit-form-drawer [&>div:first-child]:shrink-0">
          {form && <CreditForm type={form.type} party={form.party} balance={form.balance ?? 0} kind={kind} onDone={() => setForm(null)} />}
        </DrawerContent>
      </Drawer>

      <Drawer open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{rw ? "Siba umuntu?" : "Delete person?"}</DrawerTitle>
            <DrawerDescription>{removing?.name} — {rw ? "Amateka yose azasibwa" : "All history will be removed"}</DrawerDescription>
          </DrawerHeader>
          <div className="flex gap-2 px-4 pb-8">
            <Button variant="outline" className="h-12 flex-1 rounded-full" onClick={() => setRemoving(null)}>{t("cancel")}</Button>
            <Button variant="destructive" className="h-12 flex-1 rounded-full" disabled={busy} onClick={async () => {
              if (!removing) return;
              setBusy(true);
              try {
                await deletePerson(removing.id);
                try { await trackAction("person_deleted"); await maybeSendUsage(); } catch { /* */ }
                toast.success(rw ? "Byasibwe" : "Deleted"); setRemoving(null);
              }
              finally { setBusy(false); }
            }}>{rw ? "Siba" : "Delete"}</Button>
          </div>
        </DrawerContent>
      </Drawer>

      {/* Fixed primary action — black button above bottom nav */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(100px+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 pb-3">
        <Button
          type="button"
          data-guide-target="add-person"
          onClick={() => setForm({ type: "person" })}
          className="pointer-events-auto h-12 w-full max-w-[calc(448px-2rem)] rounded-full bg-[#E66719] text-[#24140B] shadow-lg hover:bg-[#F2782D]"
        >
          <Plus className="size-5" />
          {t("addParty")}
        </Button>
      </div>
    </div>
  );
}

function CreditForm({ type, party, balance, kind, onDone }: { type: FormKind; party?: Party; balance: number; kind: PartyKind; onDone: () => void }) {
  const { t, lang } = useI18n();
  const rw = lang === "rw";
  const [name, setName] = useState(party?.name ?? "");
  const [phone, setPhone] = useState(party?.phone ?? "");
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");
  const [deadline, setDeadline] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [phoneError, setPhoneError] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    const drawer = formRef.current?.closest<HTMLElement>("[data-credit-form-drawer]");
    if (!viewport || !drawer) return;
    const resize = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      drawer.style.setProperty("--ikayi-credit-inset", `${inset}px`);
      drawer.style.setProperty("--ikayi-credit-height", `${viewport.height}px`);
      const fields = fieldsRef.current;
      const focused = document.activeElement;
      if (!fields || !focused || !fields.contains(focused)) return;
      const bounds = fields.getBoundingClientRect();
      const control = focused.getBoundingClientRect();
      if (control.bottom > bounds.bottom) fields.scrollTop += control.bottom - bounds.bottom + 12;
      else if (control.top < bounds.top) fields.scrollTop -= bounds.top - control.top + 12;
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
      drawer.style.removeProperty("--ikayi-credit-inset");
      drawer.style.removeProperty("--ikayi-credit-height");
    };
  }, []);

  const title = type === "person" ? t("addParty") : type === "edit" ? t("edit") : type === "debt" ? t("addDebtLbl") : t("recordPayment");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const number = phone.trim();
    if ((type === "person" || type === "edit") && number && !/^07[0-9]{8}$/.test(number)) {
      setPhoneError(true);
      phoneRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const n = Number(amount);
      const days = isoToDueDays(deadline || undefined);
      if (type === "person") await addPerson(name, number, kind, n || 0, desc, days);
      else if (party) {
        if (type === "edit") {
          if (!name.trim()) throw new Error(t("name"));
          await db.parties.update(party.id, { name: name.trim(), phone: number });
          await recordCreditOperation();
        } else if (type === "debt") await addDebt(party.id, n, desc, days);
        else await pay(party.id, n, date);
      }
      const analyticsAction = type === "person"
        ? (kind === "customer" ? "customer_added" : "supplier_added")
        : type === "debt" ? "debt_added" : type === "payment" ? "payment_recorded" : null;
      if (analyticsAction) {
        try { await trackAction(analyticsAction); await maybeSendUsage(); } catch { /* */ }
      }
      if (localStorage.getItem("ikayi-sync-mode") === "auto" && navigator.onLine) {
        const syncResult = await fullSync();
        if (!syncResult.ok) toast.message(`Saved locally; cloud sync pending: ${syncResult.reason}`);
      }
      toast.success(t("save"));
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DrawerHeader className="shrink-0">
        <DrawerTitle>{title}{party ? ` — ${party.name}` : ""}</DrawerTitle>
        <DrawerDescription>{type === "payment" ? `${t("balance")}: ${fmt(balance)}` : rw ? "Amakuru y'ideni" : "Credit details"}</DrawerDescription>
      </DrawerHeader>
      <form ref={formRef} onSubmit={submit} className="flex min-h-0 flex-col">
        <div ref={fieldsRef} className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-4 pb-3" data-vaul-no-drag>
          {(type === "person" || type === "edit") && (
            <>
              <label className="block space-y-1 text-sm">{t("name")}<Input aria-label={t("name")} autoFocus required value={name} onChange={(e) => setName(e.target.value)} className="h-12 rounded-xl" /></label>
              <label className="block space-y-1 text-sm">
                {t("phone")} {rw ? "(si ngombwa)" : "(optional)"}
                <Input ref={phoneRef} type="tel" value={phone} aria-invalid={phoneError}
                  aria-describedby={phoneError ? errorId : undefined}
                  onChange={(e) => { setPhone(e.target.value); setPhoneError(false); }}
                  className="h-12 rounded-xl aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive" />
              </label>
              {phoneError && (
                <p id={errorId} role="alert" className="text-sm text-destructive">
                  {rw ? "Andika nimero ya telefone y'imibare 10 itangirwa na 07, cyangwa uyisige ubusa."
                    : "Enter a 10-digit phone number starting with 07, or leave it blank."}
                </p>
              )}
            </>
          )}

          {type !== "edit" && type !== "payment" && (
            <>
              <label className="block space-y-1 text-sm">{t("description")}<Input aria-label={t("description")} value={desc} onChange={(e) => setDesc(e.target.value)} className="h-12 rounded-xl" placeholder={rw ? "Urugero: isuka, ifu…" : "e.g. flour, soap…"} /></label>
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-sm font-medium"><CalendarDays className="size-4 text-primary" />{rw ? "Igihe cyo kwishyura (si ngombwa)" : "Payment deadline (optional)"}</p>
                <DeadlinePicker valueIso={deadline} onChange={setDeadline} lang={lang === "rw" ? "rw" : "en"} placeholder={rw ? "Hitamo itariki" : "Pick a date"} />
              </div>
              <label className="block space-y-1 text-sm">{t("amount")} (RWF)<Input aria-label={t("amount")} type="number" inputMode="numeric" min={type === "person" ? 0 : 1} step="1" enterKeyHint="done" required={type !== "person"} value={amount} onChange={(e) => setAmount(e.target.value)} className="h-12 rounded-xl text-lg font-semibold" /></label>
            </>
          )}

          {type === "payment" && (
            <>
              <label className="block space-y-1 text-sm">{rw ? "Itariki y'ubwishyu" : "Payment date"}<Input aria-label={rw ? "Itariki y'ubwishyu" : "Payment date"} type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="h-12 rounded-xl" /></label>
              <label className="block space-y-1 text-sm">{t("amount")} (RWF)<Input aria-label={t("amount")} type="number" inputMode="numeric" min={1} step="1" required value={amount} onChange={(e) => setAmount(e.target.value)} className="h-12 rounded-xl text-lg font-semibold" autoFocus /></label>
              <div className="grid grid-cols-3 gap-2">{[20, 50, 100].map((pct) => (<Button type="button" key={pct} variant={Number(amount) === Math.round((balance * pct) / 100) ? "default" : "outline"} className="h-11 rounded-full" onClick={() => setAmount(String(Math.round((balance * pct) / 100)))}>{pct}%</Button>))}</div>
            </>
          )}

        </div>
        <div className="ikayi-credit-form-actions grid shrink-0 grid-cols-[auto_1fr] gap-2 border-t bg-background px-4 pt-3">
          <Button type="button" variant="ghost" className="h-12 rounded-full" onClick={onDone}>{t("cancel")}</Button>
          <Button type="submit" disabled={busy} className="h-12 w-full rounded-full">{busy ? t("pleaseWait") : t("save")}</Button>
        </div>
      </form>
    </>
  );
}
