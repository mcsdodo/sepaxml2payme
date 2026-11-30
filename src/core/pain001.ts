/**
 * SEPA XML payment order (ISO 20022 pain.001) -> payments -> payme links.
 *
 * Pure functions, no I/O, no runtime dependencies. The caller parses the XML
 * (browser DOMParser, or @xmldom/xmldom in Node and Bun) and passes the
 * Document or its root element.
 *
 * payme links follow the Slovak Banking Association's Payment Link Standard
 * 2.0: https://payme.sk/2/p/PME?IBAN=..&AM=..&CC=EUR[&DT][&PI][&MSG]&CN=..
 * The standard has no payer field, so the payer account never reaches the link.
 */
import type { Issue } from "./issues.js";

export const PAIN001_NS_PREFIX = "urn:iso:std:iso:20022:tech:xsd:pain.001.";

export const SUPPORTED_VERSIONS = {
  "pain.001.001.03": "urn:iso:std:iso:20022:tech:xsd:pain.001.001.03",
  "pain.001.001.09": "urn:iso:std:iso:20022:tech:xsd:pain.001.001.09",
} as const;

export type Pain001Version = keyof typeof SUPPORTED_VERSIONS;

/** payme field limits from the Payment Link Standard 2.0. */
export const PAYME_LIMITS = { AM: 9, PI: 35, CN: 70, MSG: 140 } as const;

export interface Payer {
  name: string;
  iban: string;
  /** ReqdExctnDt as YYYYMMDD: the requested execution date, NOT a deadline. */
  date: string;
}

export interface Payment {
  amount: string;
  cents: number;
  currency: string;
  iban: string;
  bic: string;
  /** EndToEndId, e.g. "/VS112026/SS0/KS0000"; "" when NOTPROVIDED. */
  reference: string;
  creditor: string;
  message: string;
  street: string;
  city: string;
  dueDate: string;
  payer: Payer;
  vs: string;
  ss: string;
  ks: string;
  warnings: Issue[];
  link: string;
}

export interface Pain001Result {
  /** null when the document is not a supported pain.001 version. */
  version: Pain001Version | null;
  payers: Payer[];
  payments: Payment[];
  totalCents: number;
  /** File-level problems: not pain.001, unknown version, no payments, header mismatch. */
  errors: Issue[];
}

/**
 * The DOM shape this module reads. Both the browser DOM and @xmldom/xmldom
 * fit it, so neither is a dependency.
 */
export interface XNode {
  nodeType: number;
  localName?: string | null;
  namespaceURI?: string | null;
  textContent?: string | null;
  firstChild: XNode | null;
  nextSibling: XNode | null;
  getAttribute?(name: string): string | null;
}

export interface XDocument {
  documentElement: XNode | null;
}

export type Detection =
  | { kind: "supported"; version: Pain001Version }
  | { kind: "unsupported"; namespace: string }
  | { kind: "other" };

function kid(el: XNode | null, name: string): XNode | null {
  if (!el) return null;
  for (let c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1 && c.localName === name) return c;
  }
  return null;
}

function kids(el: XNode | null, name: string): XNode[] {
  const out: XNode[] = [];
  if (!el) return out;
  for (let c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1 && c.localName === name) out.push(c);
  }
  return out;
}

function at(el: XNode | null, path: string): XNode | null {
  let cur = el;
  for (const n of path.split("/")) cur = kid(cur, n);
  return cur;
}

function txt(el: XNode | null, path: string): string {
  const n = at(el, path);
  return n?.textContent ? n.textContent.trim() : "";
}

function rootOf(input: XDocument | XNode | null | undefined): XNode | null {
  if (!input) return null;
  if ("documentElement" in input) return input.documentElement;
  return input;
}

export function stripDiacritics(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function ibanOk(iban: string): boolean {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{1,30}$/.test(iban)) return false;
  const s = iban.slice(4) + iban.slice(0, 4);
  let r = 0;
  for (const ch of s) {
    const v = /[0-9]/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of v) r = (r * 10 + Number(d)) % 97;
  }
  return r === 1;
}

export function toCents(amount: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) return NaN;
  const [whole, frac = ""] = amount.split(".");
  return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
}

function symbols(endToEndId: string): { vs: string; ss: string; ks: string } {
  const pick = (code: string) => {
    const m = endToEndId.match(new RegExp("/" + code + "([0-9]*)"));
    return m ? m[1] : "";
  };
  return { vs: pick("VS"), ss: pick("SS"), ks: pick("KS") };
}

// Same rule as Python urllib.parse.quote_plus for the characters we emit.
function qp(s: string): string {
  return encodeURIComponent(s).replace(/%20/g, "+");
}

/** today: "YYYYMMDD". DT is set only for a due date after today. */
export function paymeLink(
  p: Pick<Payment, "iban" | "amount" | "dueDate" | "reference" | "message" | "creditor">,
  today: string,
): string {
  let q = "IBAN=" + p.iban + "&AM=" + p.amount + "&CC=EUR";
  if (p.dueDate && p.dueDate > today) q += "&DT=" + p.dueDate;
  if (p.reference) q += "&PI=" + qp(p.reference);
  if (p.message) q += "&MSG=" + qp(p.message);
  q += "&CN=" + qp(p.creditor);
  return "https://payme.sk/2/p/PME?" + q;
}

/**
 * Decode the file by the encoding in its XML declaration (UTF-8 when there is
 * none). Throws on an encoding this runtime cannot decode: a guess would
 * corrupt names and messages without any error.
 */
export function decodeXml(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const m = head.match(/encoding=["']([^"']+)["']/i);
  const enc = m ? m[1] : "utf-8";
  let dec: TextDecoder;
  try {
    dec = new TextDecoder(enc);
  } catch {
    throw new Error(`Unsupported XML encoding: ${enc}`);
  }
  return dec.decode(bytes);
}

/** Which pain.001 version, if any, the root element is. */
export function detectPain001(input: XDocument | XNode | null | undefined): Detection {
  const root = rootOf(input);
  if (!root || root.localName !== "Document") return { kind: "other" };
  const ns = root.namespaceURI ?? "";
  for (const [version, uri] of Object.entries(SUPPORTED_VERSIONS)) {
    if (ns === uri) return { kind: "supported", version: version as Pain001Version };
  }
  if (ns.startsWith(PAIN001_NS_PREFIX)) return { kind: "unsupported", namespace: ns };
  return { kind: "other" };
}

/** ReqdExctnDt: an ISODate in .03, a Dt or DtTm choice in .09. Returns YYYYMMDD. */
function executionDate(pmt: XNode): string {
  const el = kid(pmt, "ReqdExctnDt");
  if (!el) return "";
  const inner = kid(el, "Dt") ?? kid(el, "DtTm");
  const raw = (inner ?? el).textContent?.trim() ?? "";
  return raw.slice(0, 10).replace(/-/g, "");
}

/** BIC in .03, BICFI in .09. */
function bicOf(agent: XNode | null): string {
  const fi = kid(agent, "FinInstnId");
  return txt(fi, "BICFI") || txt(fi, "BIC");
}

/**
 * The creditor address as two lines. Three forms exist in both versions:
 * - unstructured: AdrLine 1 = street, AdrLine 2 = town
 * - structured: StrtNm, BldgNb, PstCd, TwnNm
 * - hybrid: TwnNm (and PstCd) structured, the street in AdrLine
 * A structured field wins; AdrLine fills what is missing.
 */
function addressOf(party: XNode | null): { street: string; city: string } {
  const adr = kid(party, "PstlAdr");
  if (!adr) return { street: "", city: "" };
  const strt = [txt(adr, "StrtNm"), txt(adr, "BldgNb")].filter(Boolean).join(" ");
  const town = [txt(adr, "TwnNm"), txt(adr, "PstCd")].filter(Boolean).join(", ");
  const lines = kids(adr, "AdrLine").map((l) => l.textContent?.trim() ?? "");
  const street = strt || lines[0] || "";
  // AdrLine 2 is the town only in the unstructured form.
  const city = town || (strt ? "" : lines[1] || "");
  return { street: stripDiacritics(street), city: stripDiacritics(city) };
}

function empty(version: Pain001Version | null, errors: Issue[]): Pain001Result {
  return { version, payers: [], payments: [], totalCents: 0, errors };
}

/**
 * input: the parsed Document or its root element. today: "YYYYMMDD".
 * Never throws on bad content: every problem is an Issue in the result.
 */
export function parsePain001(input: XDocument | XNode | null | undefined, today: string): Pain001Result {
  const det = detectPain001(input);
  if (det.kind === "other") return empty(null, [{ code: "NOT_PAIN001" }]);
  if (det.kind === "unsupported") return empty(null, [{ code: "UNSUPPORTED_VERSION", namespace: det.namespace }]);
  const root = rootOf(input)!;
  const init = kid(root, "CstmrCdtTrfInitn");
  if (!init) return empty(det.version, [{ code: "NOT_PAIN001" }]);

  const hdr = kid(init, "GrpHdr");
  const payers: Payer[] = [];
  const payments: Payment[] = [];
  for (const pmt of kids(init, "PmtInf")) {
    const payer: Payer = {
      name: txt(pmt, "Dbtr/Nm"),
      iban: txt(pmt, "DbtrAcct/Id/IBAN").replace(/\s/g, "").toUpperCase(),
      date: executionDate(pmt),
    };
    payers.push(payer);
    for (const tx of kids(pmt, "CdtTrfTxInf")) {
      const warn: Issue[] = [];
      const amtEl = at(tx, "Amt/InstdAmt");
      const amount = amtEl?.textContent ? amtEl.textContent.trim() : "";
      const currency = amtEl?.getAttribute?.("Ccy") ?? "";
      const cents = toCents(amount);
      const iban = txt(tx, "CdtrAcct/Id/IBAN").replace(/\s/g, "").toUpperCase();
      let reference = txt(tx, "PmtId/EndToEndId");
      if (reference.toUpperCase() === "NOTPROVIDED") reference = "";
      let creditor = stripDiacritics(txt(tx, "Cdtr/Nm"));
      // Ustrd may repeat (0..n); join the parts with a space.
      let message = stripDiacritics(
        kids(kid(tx, "RmtInf"), "Ustrd")
          .map((u) => u.textContent?.trim() ?? "")
          .filter(Boolean)
          .join(" "),
      );
      if (!ibanOk(iban)) warn.push({ code: "IBAN_CHECKSUM" });
      if (currency !== "EUR") warn.push({ code: "CURRENCY", currency });
      if (!(cents > 0)) warn.push({ code: "AMOUNT_INVALID", amount });
      if (amount.length > PAYME_LIMITS.AM) warn.push({ code: "AMOUNT_TOO_LONG", max: PAYME_LIMITS.AM });
      if (!creditor) warn.push({ code: "CREDITOR_MISSING" });
      if (reference.length > PAYME_LIMITS.PI) {
        warn.push({ code: "TRUNCATED", field: "PI", max: PAYME_LIMITS.PI });
        reference = reference.slice(0, PAYME_LIMITS.PI);
      }
      if (creditor.length > PAYME_LIMITS.CN) {
        warn.push({ code: "TRUNCATED", field: "CN", max: PAYME_LIMITS.CN });
        creditor = creditor.slice(0, PAYME_LIMITS.CN);
      }
      if (message.length > PAYME_LIMITS.MSG) {
        warn.push({ code: "TRUNCATED", field: "MSG", max: PAYME_LIMITS.MSG });
        message = message.slice(0, PAYME_LIMITS.MSG);
      }
      const p: Payment = {
        amount,
        cents,
        currency,
        iban,
        reference,
        creditor,
        message,
        bic: bicOf(kid(tx, "CdtrAgt")),
        ...addressOf(kid(tx, "Cdtr")),
        dueDate: payer.date,
        payer,
        ...symbols(reference),
        warnings: warn,
        link: "",
      };
      p.link = paymeLink(p, today);
      payments.push(p);
    }
  }
  const totalCents = payments.reduce((s, p) => s + (p.cents || 0), 0);
  const errors: Issue[] = [];
  const nb = Number(txt(hdr, "NbOfTxs"));
  const ctrl = txt(hdr, "CtrlSum");
  if (!payments.length) errors.push({ code: "NO_PAYMENTS" });
  if (nb && nb !== payments.length) errors.push({ code: "COUNT_MISMATCH", declared: nb, actual: payments.length });
  if (ctrl && toCents(ctrl) !== totalCents) errors.push({ code: "CTRLSUM_MISMATCH", declared: ctrl, actualCents: totalCents });
  return { version: det.version, payers, payments, totalCents, errors };
}

/** Data model for bysquare/pay encode(). type 1 = PaymentOptions.PaymentOrder. */
export interface BysquareModel {
  payments: Array<{
    type: 1;
    amount: number;
    currencyCode: "EUR";
    beneficiary: { name: string; street?: string; city?: string };
    bankAccounts: Array<{ iban: string; bic?: string }>;
    variableSymbol?: string;
    specificSymbol?: string;
    constantSymbol?: string;
    paymentNote?: string;
    paymentDueDate?: string;
  }>;
}

export function bysquareModel(p: Payment, today: string): BysquareModel {
  const pay: BysquareModel["payments"][number] = {
    type: 1,
    amount: p.cents / 100,
    currencyCode: "EUR",
    beneficiary: { name: p.creditor },
    bankAccounts: [{ iban: p.iban }],
  };
  if (p.vs) pay.variableSymbol = p.vs;
  if (p.ss) pay.specificSymbol = p.ss;
  if (p.ks) pay.constantSymbol = p.ks;
  if (p.message) pay.paymentNote = p.message;
  if (p.bic) pay.bankAccounts[0].bic = p.bic;
  if (p.street) pay.beneficiary.street = p.street;
  if (p.city) pay.beneficiary.city = p.city;
  if (p.dueDate && p.dueDate > today) pay.paymentDueDate = p.dueDate;
  return { payments: [pay] };
}
