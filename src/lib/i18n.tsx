import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "en" | "rw";

const dict = {
  sell: ["Sell", "Gurisha"],
  stock: ["Stock", "Ububiko"],
  credit: ["Credit", "Amadeni"],
  history: ["History", "Amateka"],
  settings: ["Settings", "Igena"],
  search: ["Search products…", "Shakisha…"],
  all: ["All", "Byose"],
  lowStock: ["Low stock", "Ububiko buke"],
  outOfStock: ["Out of stock", "Nta bubiko"],
  inStock: ["in stock", "mu bubiko"],
  costValue: ["Stock cost value", "Agaciro k'ububiko"],
  todayCash: ["Today's cash", "Amafaranga y'uyu munsi"],
  todayCredit: ["Today's credit", "Amadeni y'uyu munsi"],
  qty: ["Quantity", "Ingano"],
  total: ["Total", "Igiteranyo"],
  cash: ["Cash", "Amafaranga"],
  creditIdeni: ["Credit (Ideni)", "Ideni"],
  customerOptional: ["Customer (optional)", "Umukiriya (si ngombwa)"],
  noteOptional: ["Note (optional)", "Ibisobanuro (si ngombwa)"],
  confirmSale: ["Confirm sale", "Emeza igurisha"],
  pleaseWait: ["Please wait…", "Tegereza…"],
  phone: ["Phone", "Telefone"],
  customer: ["Customer", "Umukiriya"],
  owesMe: ["Who owes you", "Bandimo"],
  iOwe: ["Who you owe", "Ndimo"],
  balance: ["Balance", "Asigaye"],
  recordPayment: ["Record payment", "Ubwishyu"],
  amount: ["Amount", "Amafaranga"],
  remind: ["Remind", "Ibutsa"],
  addProduct: ["Add product", "Ongeraho igicuruzwa"],
  edit: ["Edit", "Hindura"],
  save: ["Save", "Bika"],
  cancel: ["Cancel", "Reka"],
  category: ["Category", "Icyiciro"],
  unit: ["Unit", "Igipimo"],
  takePhoto: ["Take product photo", "Fata ifoto"],
  removePhoto: ["Remove photo", "Kuraho ifoto"],
  capturePhoto: ["Capture photo", "Fata ifoto"],
  closeCamera: ["Close camera", "Funga kamera"],
  retryCamera: ["Try camera again", "Ongera ugerageze"],
  cameraUnsupported: ["Camera needs HTTPS.", "Kamera ikenera HTTPS."],
  cameraDenied: ["Allow camera access.", "Emera kamera."],
  cameraStarting: ["Camera starting…", "Kamera iracyafunguka…"],
  cameraFailed: ["Could not capture photo.", "Ifoto ntiyafashwe."],
  cost: ["Cost price", "Igiciro cyo kurangura"],
  sellPrice: ["Selling price", "Igiciro cyo kugurisha"],
  openingStock: ["Opening stock", "Ububiko bwo gutangira"],
  minAlert: ["Minimum alert", "Urugero ntarengwa"],
  stockIn: ["Receive", "Rangura"],
  count: ["Count", "Bara"],
  counted: ["Counted on shelf", "Ibyabaruwe"],
  system: ["System", "Sisitemu"],
  fromSupplier: ["On credit from supplier", "Ku ideni kuvuye kuri urangura"],
  none: ["None", "Ntawe"],
  days: ["days", "iminsi"],
  overdue: ["Overdue", "Byarenze igihe"],
  payments: ["Payments", "Ubwishyu"],
  noItems: ["Nothing here yet", "Nta kintu kirimo"],
  cashCollected: ["Cash collected", "Amafaranga yinjiye"],
  creditGiven: ["Credit given", "Amadeni yatanzwe"],
  today: ["Today", "Uyu munsi"],
  reversed: ["Reversed", "Byasubijwe"],
  online: ["Online", "Kuri murandasi"],
  offline: ["Offline", "Nta murandasi"],
  cloudSync: ["Cloud sync", "Guhuza amakuru kuri cloud"],
  autoSync: ["Sync automatically when online", "Guhuza amakuru byikora iyo murandasi ihari"],
  autoSyncHint: ["When this is on, Ikayi syncs your credit book whenever your phone can reach the internet. You can turn it off at any time.", "Iyo byemejwe, Ikayi ihuza amakuru y'igitabo cy'amadeni igihe telefone ifite murandasi. Ushobora kubihagarika igihe icyo ari cyo cyose."],
  syncNow: ["Sync now", "Huza amakuru ubu"],
  syncDone: ["Sync completed", "Amakuru yahujwe neza"],
  pending: ["saved on this device", "bibitswe kuri aya makuru"],
  shopName: ["Shop name", "Izina ry'iduka"],
  currency: ["Currency", "Ifaranga"],
  exportJson: ["Export backup (JSON)", "Bika kopi (JSON)"],
  exportCsv: ["Export sales (CSV)", "Bika igurisha (CSV)"],
  reloadDemo: ["Reload demo data", "Garura amakuru y'igerageza"],
  deleteProduct: ["Delete product", "Siba igicuruzwa"],
  confirmDelete: ["Delete this product?", "Siba iki gicuruzwa?"],
  emptyShop: ["No products yet.", "Nta bicuruzwa."],
  reset: ["Clear app data…", "Siba amakuru y'app…"],
  confirmReset: ["This only clears Ikayi Yange data — not your phone.", "Ibi bisiba gusa amakuru ya Ikayi Yange — si telefone."],
  addParty: ["Add person", "Ongera"],
  addDebtLbl: ["Add debt", "Ongera ideni"],
  description: ["Description", "Ibisobanuro"],
  supplier: ["Supplier", "Urangura"],
  dueIn: ["Credit period", "Igihe cy'ideni"],
  notEnough: ["Not enough stock", "Ububiko ntibuhagije"],
  profit: ["Profit", "Inyungu"],
  welcomeTitle: ["Welcome to Ikayi Yange", "Murakaza neza kuri Ikayi Yange"],
  welcomeBody: ["Sign in to back up to the cloud. You can skip and work offline.", "Injira kugira ngo ubike kuri cloud. Urashobora gusiga."],
  continueGoogle: ["Continue with Google", "Komeza na Google"],
  email: ["Email", "Imeyili"],
  password: ["Password", "Ijambo ry'ibanga"],
  signIn: ["Sign in", "Injira"],
  signUp: ["Sign up", "Iyandikishe"],
  skipForNow: ["Skip for now — use offline", "Siga ubu — koresha nta murandasi"],
} as const;

type Key = keyof typeof dict;

const I18nContext = createContext<{
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: Key) => string;
} | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const s = localStorage.getItem("ikayi-lang");
      return s === "en" || s === "rw" ? s : "rw";
    } catch {
      return "rw";
    }
  });
  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem("ikayi-lang", l);
    } catch {}
  };
  const t = (k: Key) => dict[k][lang === "rw" ? 1 : 0];
  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n outside provider");
  return ctx;
}

export function reminderText(name: string, balance: number, lang: Lang) {
  const fmt = (n: number) => n.toLocaleString("en-RW") + " RWF";
  if (lang === "rw") {
    return `Muraho ${name}, usigaje ${fmt(balance)} kuri Ikayi Yange. Murakoze.`;
  }
  return `Hello ${name}, your balance is ${fmt(balance)} on Ikayi Yange. Thank you.`;
}
