import { db, type PartyKind } from "@/lib/credit-db";

type ReportRow = {
  number: number;
  name: string;
  phone: string;
  balance: number;
  lastActivity: number;
};

type ReportPage = {
  kind: PartyKind;
  rows: ReportRow[];
  total: number;
  pageInSection: number;
  pagesInSection: number;
};

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const ROWS_PER_PAGE = 21;

function ascii(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7E]/g, "?");
}

function pdfString(value: string): string {
  return ascii(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function money(value: number): string {
  return `${Math.round(value).toLocaleString("en-US")} RWF`;
}

function shortDate(value: number): string {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-GB");
}

function color(hex: string): string {
  const clean = hex.replace("#", "");
  const values = [0, 2, 4].map((i) => (parseInt(clean.slice(i, i + 2), 16) / 255).toFixed(3));
  return values.join(" ");
}

function text(
  commands: string[],
  x: number,
  top: number,
  size: number,
  value: string,
  shade = "#382B24",
  bold = false,
) {
  commands.push(`${color(shade)} rg BT /${bold ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${x} ${PAGE_HEIGHT - top} Tm (${pdfString(value)}) Tj ET`);
}

function rect(commands: string[], x: number, top: number, width: number, height: number, shade: string) {
  commands.push(`${color(shade)} rg ${x} ${PAGE_HEIGHT - top - height} ${width} ${height} re f`);
}

function line(commands: string[], x1: number, top: number, x2: number, shade = "#E9E2DC") {
  commands.push(`${color(shade)} RG 0.6 w ${x1} ${PAGE_HEIGHT - top} m ${x2} ${PAGE_HEIGHT - top} l S`);
}

function truncate(value: string, length: number): string {
  const clean = ascii(value);
  return clean.length > length ? `${clean.slice(0, length - 1)}…`.replace("…", ".") : clean;
}

function pageContent(page: ReportPage, lang: "en" | "rw", pageNumber: number, totalPages: number): string {
  const rw = lang === "rw";
  const commands: string[] = [];
  const title = page.kind === "customer"
    ? (rw ? "ABANDIMO AMADENI" : "CUSTOMERS WHO OWE YOU")
    : (rw ? "ABO NDIMO AMADENI" : "PEOPLE YOU OWE");
  const subtitle = page.kind === "customer"
    ? (rw ? "Abantu bagifite umwenda wo kukwishyura" : "People with an outstanding balance to pay you")
    : (rw ? "Abantu ugifitiye umwenda" : "People you still need to pay");

  rect(commands, 0, 0, PAGE_WIDTH, 12, "#E87828");
  text(commands, 40, 53, 22, "IKAYI YANGE", "#382B24", true);
  text(commands, 40, 72, 9, rw ? "RAPORO Y'IKAYI Y'AMADENI" : "CREDIT BOOK REPORT", "#8B786C");
  text(commands, 438, 54, 9, shortDate(Date.now()), "#8B786C");
  line(commands, 40, 91, 555, "#E9E2DC");

  text(commands, 40, 124, 16, title, "#B95012", true);
  text(commands, 40, 144, 9, subtitle, "#75665D");

  rect(commands, 40, 164, 515, 58, "#FFF1E6");
  text(commands, 56, 186, 8, rw ? "UMUBARE W'ABANTU" : "PEOPLE LISTED", "#8B6650", true);
  text(commands, 56, 207, 15, String(page.rows.length), "#382B24", true);
  text(commands, 292, 186, 8, rw ? "UMWENDA WOOSE" : "TOTAL OUTSTANDING", "#8B6650", true);
  text(commands, 292, 207, 15, money(page.total), "#B95012", true);

  const headerTop = 246;
  rect(commands, 40, headerTop, 515, 29, "#F4F0EC");
  text(commands, 48, headerTop + 19, 8, "NO.", "#75665D", true);
  text(commands, 82, headerTop + 19, 8, rw ? "IZINA" : "NAME", "#75665D", true);
  text(commands, 270, headerTop + 19, 8, rw ? "TELEFONI" : "PHONE", "#75665D", true);
  text(commands, 385, headerTop + 19, 8, rw ? "UMWENDA" : "BALANCE", "#75665D", true);
  text(commands, 495, headerTop + 19, 8, rw ? "ITARIKI" : "UPDATED", "#75665D", true);

  if (!page.rows.length) {
    text(commands, 48, 310, 10, rw ? "Nta makuru ahari." : "There are no records in this section.", "#8B786C");
  }

  page.rows.forEach((row, index) => {
    const top = headerTop + 29 + index * 24;
    if (index % 2 === 0) rect(commands, 40, top, 515, 24, "#FCFAF8");
    text(commands, 48, top + 16, 8, String(row.number), "#8B786C");
    text(commands, 82, top + 16, 9, truncate(row.name, 29), "#382B24", true);
    text(commands, 270, top + 16, 8, truncate(row.phone || "-", 17), "#75665D");
    text(commands, 385, top + 16, 8, truncate(money(row.balance), 14), row.balance < 0 ? "#167A56" : "#382B24", true);
    text(commands, 495, top + 16, 8, shortDate(row.lastActivity), "#75665D");
    line(commands, 40, top + 24, 555, "#EEE8E2");
  });

  line(commands, 40, 798, 555, "#E9E2DC");
  text(commands, 40, 817, 8, `IKAYI YANGE  |  ${rw ? "RAPORO YAKO" : "YOUR CREDIT BOOK"}`, "#9B8C82");
  text(commands, 495, 817, 8, `${pageNumber} / ${totalPages}`, "#9B8C82");
  return commands.join("\n");
}

function buildPdf(contents: string[]): Blob {
  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  const pageIds = contents.map((_, index) => 5 + index * 2);
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${contents.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";

  contents.forEach((content, index) => {
    const pageId = 5 + index * 2;
    const streamId = pageId + 1;
    const length = new TextEncoder().encode(content).length;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`;
    objects[streamId] = `<< /Length ${length} >>\nstream\n${content}\nendstream`;
  });

  let output = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = new TextEncoder().encode(output).length;
    output += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = new TextEncoder().encode(output).length;
  output += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    output += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([output], { type: "application/pdf" });
}

export async function downloadCreditReport(kind: PartyKind | "all", lang: "en" | "rw"): Promise<void> {
  const [parties, debts, payments] = await Promise.all([
    db.parties.toArray(),
    db.debts.toArray(),
    db.payments.toArray(),
  ]);
  const kinds: PartyKind[] = kind === "all" ? ["customer", "supplier"] : [kind];
  const sections = kinds.map((sectionKind) => {
    const rows = parties
      .filter((party) => party.kind === sectionKind)
      .map((party) => {
        const ownDebts = debts.filter((entry) => entry.partyId === party.id);
        const ownPayments = payments.filter((entry) => entry.partyId === party.id);
        const balance = ownDebts.reduce((sum, entry) => sum + entry.amount, 0)
          - ownPayments.reduce((sum, entry) => sum + entry.amount, 0);
        const lastActivity = Math.max(
          party.createdAt,
          ...ownDebts.map((entry) => entry.createdAt),
          ...ownPayments.map((entry) => entry.createdAt),
        );
        return { name: party.name, phone: party.phone, balance, lastActivity };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return { kind: sectionKind, rows };
  });

  const pages: ReportPage[] = [];
  for (const section of sections) {
    const pageCount = Math.max(1, Math.ceil(section.rows.length / ROWS_PER_PAGE));
    const total = section.rows.reduce((sum, row) => sum + row.balance, 0);
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
      const start = pageIndex * ROWS_PER_PAGE;
      pages.push({
        kind: section.kind,
        rows: section.rows.slice(start, start + ROWS_PER_PAGE).map((row, index) => ({
          number: start + index + 1,
          ...row,
        })),
        total,
        pageInSection: pageIndex + 1,
        pagesInSection: pageCount,
      });
    }
  }

  const content = pages.map((page, index) => pageContent(page, lang, index + 1, pages.length));
  const blob = buildPdf(content);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = kind === "all"
    ? `ikayi-yange-credit-report-${new Date().toISOString().slice(0, 10)}.pdf`
    : `ikayi-yange-${kind}-report-${new Date().toISOString().slice(0, 10)}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
