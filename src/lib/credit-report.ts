import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { db, type Entry, type Party, type PartyKind } from "@/lib/credit-db";

type ReportPerson = Party & { balance: number; debtTotal: number; paidTotal: number; lastActivity: number };
type ReportSection = { kind: PartyKind; people: ReportPerson[]; entries: Array<Entry & { personName: string; entryType: "Debt" | "Payment" }> };

const ORANGE: [number, number, number] = [226, 112, 39];
const INK: [number, number, number] = [54, 43, 35];
const MUTED: [number, number, number] = [125, 111, 101];
const PALE: [number, number, number] = [255, 244, 235];
const BORDER: [number, number, number] = [235, 229, 223];

function money(value: number): string {
  return `${Math.round(value).toLocaleString("en-US")} RWF`;
}

function dateLabel(value: number): string {
  return value ? new Date(value).toLocaleDateString("en-GB") : "—";
}

function makeSection(kind: PartyKind, parties: Party[], debts: Entry[], payments: Entry[]): ReportSection {
  const selected = parties.filter((party) => party.kind === kind);
  const people = selected.map((party) => {
    const personDebts = debts.filter((entry) => entry.partyId === party.id);
    const personPayments = payments.filter((entry) => entry.partyId === party.id);
    const debtTotal = personDebts.reduce((sum, entry) => sum + entry.amount, 0);
    const paidTotal = personPayments.reduce((sum, entry) => sum + entry.amount, 0);
    const lastActivity = Math.max(party.createdAt, ...personDebts.map((entry) => entry.createdAt), ...personPayments.map((entry) => entry.createdAt));
    return { ...party, debtTotal, paidTotal, balance: debtTotal - paidTotal, lastActivity };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const names = new Map(selected.map((party) => [party.id, party.name]));
  const entries = [
    ...debts.filter((entry) => names.has(entry.partyId)).map((entry) => ({ ...entry, personName: names.get(entry.partyId)!, entryType: "Debt" as const })),
    ...payments.filter((entry) => names.has(entry.partyId)).map((entry) => ({ ...entry, personName: names.get(entry.partyId)!, entryType: "Payment" as const })),
  ].sort((a, b) => a.createdAt - b.createdAt);

  return { kind, people, entries };
}

function addHeader(doc: jsPDF, title: string, subtitle: string, pageDate: string) {
  const width = doc.internal.pageSize.getWidth();
  doc.setFillColor(...ORANGE);
  doc.rect(0, 0, width, 5, "F");
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("IKAYI YANGE", 14, 19);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text("YOUR EVERYDAY CREDIT BOOK", 14, 25);
  doc.setFontSize(8);
  doc.text(pageDate, width - 14, 20, { align: "right" });
  doc.setDrawColor(...BORDER);
  doc.line(14, 30, width - 14, 30);
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(title, 14, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text(subtitle, 14, 48);
}

function addHero(doc: jsPDF, peopleCount: number, balance: number, entryCount: number, startY = 56) {
  const width = doc.internal.pageSize.getWidth() - 28;
  const gap = 3;
  const cardWidth = (width - gap * 2) / 3;
  const values = [
    { label: "PEOPLE", value: String(peopleCount) },
    { label: "OUTSTANDING", value: money(balance) },
    { label: "ACTIVITIES", value: String(entryCount) },
  ];
  values.forEach((item, index) => {
    const x = 14 + index * (cardWidth + gap);
    doc.setFillColor(...PALE);
    doc.roundedRect(x, startY, cardWidth, 23, 2.5, 2.5, "F");
    doc.setTextColor(...MUTED);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.text(item.label, x + 4, startY + 7);
    doc.setTextColor(index === 1 ? ORANGE[0] : INK[0], index === 1 ? ORANGE[1] : INK[1], index === 1 ? ORANGE[2] : INK[2]);
    doc.setFontSize(item.value.length > 15 ? 8 : 11);
    doc.text(item.value, x + 4, startY + 16);
  });
}

function addFooter(doc: jsPDF, pageNumber: number, pageCount: number) {
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...BORDER);
  doc.line(14, height - 13, width - 14, height - 13);
  doc.setTextColor(...MUTED);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.text("Ikayi Yange  ·  Private financial record", 14, height - 8);
  doc.text(`${pageNumber} / ${pageCount}`, width - 14, height - 8, { align: "right" });
}

function addSectionPages(doc: jsPDF, section: ReportSection, lang: "en" | "rw", date: string) {
  const isCustomer = section.kind === "customer";
  const title = lang === "rw"
    ? (isCustomer ? "Abakugomba" : "Abo ugomba")
    : (isCustomer ? "People who owe you" : "People you owe");
  const subtitle = lang === "rw"
    ? (isCustomer ? "Urutonde rw'abantu bakugomba n'amafaranga asigaye." : "Urutonde rw'abo ugifitiye amafaranga.")
    : (isCustomer ? "A clear overview of customers and their remaining balances." : "A clear overview of suppliers and the balances you still owe.");

  addHeader(doc, title, subtitle, date);
  addHero(doc, section.people.length, section.people.reduce((sum, person) => sum + person.balance, 0), section.entries.length);

  autoTable(doc, {
    startY: 84,
    head: [[lang === "rw" ? "Izina" : "Name", lang === "rw" ? "Telefone" : "Phone", lang === "rw" ? "Umwenda" : "Credit", lang === "rw" ? "Yishyuye" : "Paid", lang === "rw" ? "Asigaye" : "Balance", lang === "rw" ? "Iheruka" : "Last activity"]],
    body: section.people.map((person) => [person.name, person.phone || "—", money(person.debtTotal), money(person.paidTotal), money(person.balance), dateLabel(person.lastActivity)]),
    theme: "striped",
    margin: { left: 14, right: 14, bottom: 18 },
    styles: { font: "helvetica", fontSize: 7.5, cellPadding: 2.7, textColor: INK, lineColor: BORDER, lineWidth: 0.15, overflow: "linebreak" },
    headStyles: { fillColor: INK, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7 },
    alternateRowStyles: { fillColor: [250, 248, 245] },
    columnStyles: { 0: { cellWidth: 43 }, 1: { cellWidth: 29 }, 2: { cellWidth: 29, halign: "right" }, 3: { cellWidth: 27, halign: "right" }, 4: { cellWidth: 29, halign: "right", fontStyle: "bold" }, 5: { cellWidth: 24, halign: "right" } },
    didParseCell: (data) => {
      if (data.section === "body" && data.column.index === 4) data.cell.styles.textColor = ORANGE;
    },
  });

  if (section.people.length === 0) {
    const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90;
    doc.setTextColor(...MUTED);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(lang === "rw" ? "Nta bantu baranditswe muri iki gice." : "There are no people recorded in this section yet.", 14, finalY + 8);
  }

  doc.addPage();
  addHeader(
    doc,
    lang === "rw" ? "Amateka y'ibikorwa" : "Activity details",
    lang === "rw" ? "Buri mwenda n'ubwishyu byanditswe muri iyi raporo." : "Every debt and payment recorded for this group.",
    date,
  );
  addHero(doc, section.people.length, section.people.reduce((sum, person) => sum + person.balance, 0), section.entries.length);

  autoTable(doc, {
    startY: 84,
    head: [[lang === "rw" ? "Itariki" : "Date", lang === "rw" ? "Umuntu" : "Person", lang === "rw" ? "Igikorwa" : "Activity", lang === "rw" ? "Ibisobanuro" : "Description", lang === "rw" ? "Amafaranga" : "Amount"]],
    body: section.entries.map((entry) => [
      dateLabel(entry.createdAt),
      entry.personName,
      lang === "rw" ? (entry.entryType === "Debt" ? "Umwenda" : "Ubwishyu") : entry.entryType,
      entry.description || (entry.entryType === "Debt" ? "Credit added" : "Payment received"),
      money(entry.amount),
    ]),
    theme: "striped",
    margin: { left: 14, right: 14, bottom: 18 },
    styles: { font: "helvetica", fontSize: 7.5, cellPadding: 2.7, textColor: INK, lineColor: BORDER, lineWidth: 0.15, overflow: "linebreak" },
    headStyles: { fillColor: INK, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7 },
    alternateRowStyles: { fillColor: [250, 248, 245] },
    columnStyles: { 0: { cellWidth: 25 }, 1: { cellWidth: 37 }, 2: { cellWidth: 23 }, 3: { cellWidth: 78 }, 4: { cellWidth: 27, halign: "right", fontStyle: "bold" } },
    didParseCell: (data) => {
      if (data.section === "body" && data.column.index === 2) {
        data.cell.styles.textColor = data.cell.raw === "Payment" || data.cell.raw === "Ubwishyu" ? [30, 130, 89] : ORANGE;
      }
    },
  });
  if (section.entries.length === 0) {
    const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90;
    doc.setTextColor(...MUTED);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(lang === "rw" ? "Nta mwenda cyangwa ubwishyu byanditswe." : "No debt or payment activity has been recorded yet.", 14, finalY + 8);
  }
}

export async function downloadCreditReport(kind: PartyKind | "all", lang: "en" | "rw"): Promise<void> {
  const [parties, debts, payments] = await Promise.all([
    db.parties.toArray(),
    db.debts.toArray(),
    db.payments.toArray(),
  ]);
  const selectedKinds: PartyKind[] = kind === "all" ? ["customer", "supplier"] : [kind];
  const sections = selectedKinds.map((sectionKind) => makeSection(sectionKind, parties, debts, payments));
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  const today = new Date();
  const date = today.toLocaleDateString(lang === "rw" ? "rw-RW" : "en-GB");
  sections.forEach((section, index) => {
    if (index > 0) doc.addPage();
    addSectionPages(doc, section, lang, date);
  });
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    addFooter(doc, page, pageCount);
  }

  const fileName = kind === "all"
    ? `ikayi-yange-credit-report-${today.toISOString().slice(0, 10)}.pdf`
    : `ikayi-yange-${kind}-report-${today.toISOString().slice(0, 10)}.pdf`;
  const title = lang === "rw" ? "Raporo ya Ikayi Yange" : "Ikayi Yange credit report";

  if (Capacitor.isNativePlatform()) {
    const base64 = doc.output("datauristring").split(",")[1];
    if (!base64) throw new Error("Could not prepare the PDF file.");
    const saved = await Filesystem.writeFile({
      path: fileName,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title,
      text: lang === "rw" ? "Raporo yawe y'amadeni n'ubwishyu." : "Your credit book records and activity.",
      files: [saved.uri],
      dialogTitle: lang === "rw" ? "Bika cyangwa wohereze PDF" : "Save or share PDF",
    });
    return;
  }

  const blob = doc.output("blob");
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
