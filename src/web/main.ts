// The page: read a pain.001 file, show each payment with its QR code and payme
// link, and build output for an email. Everything runs in this browser.
import QRCode from "qrcode";
import { encode } from "bysquare/pay";
import {
  bysquareModel,
  decodeXml,
  issueText,
  parsePain001,
  type Issue,
  type Pain001Result,
  type Payment,
} from "../core/index.js";

declare const __APP_VERSION__: string;

interface ShownPayment extends Payment {
  qrKind: "bysquare" | "payme";
  qrBig: string;
  qrSmall: string;
  /** Slovak texts: the core warnings plus a QR fallback note. */
  notes: string[];
}

interface Shown extends Omit<Pain001Result, "payments"> {
  payments: ShownPayment[];
}

const $ = (id: string) => document.getElementById(id) as HTMLElement;

const nf = new Intl.NumberFormat("sk-SK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = (cents: number) => nf.format(cents / 100).replace(/[\u00a0\u202f]/g, " ") + " EUR";
const ibanFmt = (iban: string) => iban.replace(/(.{4})/g, "$1 ").trim();
const dateFmt = (d: string) => (d ? Number(d.slice(6, 8)) + ". " + Number(d.slice(4, 6)) + ". " + d.slice(0, 4) : "");
const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const sk = (i: Issue) => issueText(i, "sk");

function today(): string {
  const d = new Date();
  return String(d.getFullYear()) + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
}

const qrPng = (data: string, scale: number) =>
  QRCode.toDataURL(data, { errorCorrectionLevel: "M", margin: 4, scale, color: { dark: "#000000", light: "#ffffff" } });

function qrPayload(p: Payment, notes: string[]): { kind: "bysquare" | "payme"; data: string } {
  try {
    return { kind: "bysquare", data: encode(bysquareModel(p, today()) as never) };
  } catch (e) {
    notes.push("QR kód PAY by square sa nepodarilo vytvoriť (" + (e instanceof Error ? e.message : String(e)) + "). QR kód obsahuje odkaz payme.");
    return { kind: "payme", data: p.link };
  }
}

function symbolsText(p: Payment): string {
  return [p.vs && "VS " + p.vs, p.ss && "SS " + p.ss, p.ks && "KS " + p.ks].filter(Boolean).join(", ");
}

function symHtml(p: Payment): string {
  return (
    [
      ["VS", p.vs],
      ["SS", p.ss],
      ["KS", p.ks],
    ] as const
  )
    .filter(([, v]) => v)
    .map(([k, v]) => "<div><b>" + k + "</b><span>" + esc(v) + "</span></div>")
    .join("");
}

// Inline styles only: email programs drop <style> blocks and classes.
function emailHtml(r: Shown): string {
  const font = "font-family:Arial,Helvetica,sans-serif;";
  let h = '<div style="' + font + 'font-size:14px;line-height:1.5;color:#1a1a1a">';
  h += '<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">';
  r.payments.forEach((p, i) => {
    const sym = symbolsText(p);
    h += '<tr><td style="padding:12px 16px 12px 0;vertical-align:top;border-top:1px solid #dddddd">';
    h += '<img src="' + p.qrSmall + '" width="150" height="150" alt="QR platba ' + (i + 1) + '" style="display:block;width:150px;height:150px"></td>';
    h += '<td style="padding:12px 0;vertical-align:top;border-top:1px solid #dddddd">';
    h += '<div style="font-size:18px;font-weight:bold">' + (i + 1) + ") " + fmt(p.cents) + "</div>";
    h += "<div><b>" + esc(p.creditor) + "</b></div>";
    h += '<div style="font-family:Consolas,monospace">' + esc(ibanFmt(p.iban)) + "</div>";
    if (sym) h += "<div>" + esc(sym) + "</div>";
    if (p.message) h += "<div>Správa: " + esc(p.message) + "</div>";
    h += '<div style="margin-top:6px"><a href="' + esc(p.link) + '" style="color:#c2410c;font-weight:bold">Zaplatiť v aplikácii banky</a></div>';
    h += '<div style="font-size:11px;color:#666666;word-break:break-all">' + esc(p.link) + "</div>";
    h += "</td></tr>";
  });
  h += "</table></div>";
  return h;
}

function emailText(r: Shown): string {
  const lines: string[] = [];
  r.payments.forEach((p, i) => {
    const sym = symbolsText(p);
    lines.push(i + 1 + ") " + p.creditor + ": " + fmt(p.cents));
    lines.push("   IBAN " + ibanFmt(p.iban) + (sym ? ", " + sym : ""));
    if (p.message) lines.push("   Správa: " + p.message);
    lines.push("   Zaplatiť: " + p.link, "");
  });
  return lines.join("\n");
}

function setAlerts(list: Array<["bad" | "warn", string]>): void {
  $("alerts").innerHTML = list.map(([kind, msg]) => '<div class="alert ' + kind + '">' + esc(msg) + "</div>").join("");
}

let current: Shown | null = null;

function showErrors(errors: string[]): void {
  current = null;
  setAlerts(errors.map((e) => ["bad", e]));
  $("summary").classList.add("hidden");
  $("email").classList.add("hidden");
  $("cards").innerHTML = "";
}

async function render(result: Pain001Result, fileName: string): Promise<void> {
  if (!result.payments.length) {
    showErrors(result.errors.map(sk));
    return;
  }
  const payments: ShownPayment[] = [];
  for (const p of result.payments) {
    const notes = p.warnings.map(sk);
    const q = qrPayload(p, notes);
    payments.push({ ...p, notes, qrKind: q.kind, qrBig: await qrPng(q.data, 6), qrSmall: await qrPng(q.data, 3) });
  }
  const r: Shown = { ...result, payments };
  current = r;

  const warnCount = payments.filter((p) => p.notes.length).length;
  setAlerts(result.errors.map((e) => ["bad", sk(e)]));

  const payer = result.payers[0];
  const state = result.errors.length
    ? ["bad", "Skontrolujte chyby"]
    : warnCount
      ? ["warn", "Upozornenia: " + warnCount]
      : ["ok", "Údaje sedia"];
  $("summary").innerHTML =
    '<div class="stat"><span class="k">Súbor</span><span class="v">' + esc(fileName) + "</span></div>" +
    '<div class="stat"><span class="k">Platiteľ</span><span class="v">' + esc(payer?.name || "-") + ' <span class="mono">' + esc(ibanFmt(payer?.iban || "")) + "</span></span></div>" +
    '<div class="stat"><span class="k">Dátum úhrady</span><span class="v">' + esc(dateFmt(payer?.date || "")) + "</span></div>" +
    '<div class="stat"><span class="k">Platby</span><span class="v big">' + payments.length + "</span></div>" +
    '<div class="stat"><span class="k">Spolu</span><span class="v big">' + fmt(result.totalCents) + "</span></div>" +
    '<span class="pill ' + state[0] + '">' + state[1] + "</span>";
  $("summary").classList.remove("hidden");

  $("cards").innerHTML = payments
    .map(
      (p, i) =>
        '<article class="card' + (p.notes.length ? " has-warn" : "") + '">' +
        '<div class="qr"><img src="' + p.qrBig + '" alt="QR kód ' + (p.qrKind === "bysquare" ? "PAY by square" : "s odkazom payme") + " pre platbu " + (i + 1) + '"></div>' +
        '<div class="info">' +
        '<span class="num">Platba ' + (i + 1) + " z " + payments.length + "</span>" +
        '<span class="amount">' + fmt(p.cents) + "</span>" +
        '<span class="creditor">' + esc(p.creditor) + "</span>" +
        '<span class="row mono">' + esc(ibanFmt(p.iban)) + (p.bic ? " (" + esc(p.bic) + ")" : "") + "</span>" +
        '<div class="syms">' + symHtml(p) + "</div>" +
        (p.message ? '<span class="row">' + esc(p.message) + "</span>" : "") +
        '<div class="actions">' +
        '<a class="btn" href="' + esc(p.link) + '" target="_blank" rel="noopener noreferrer">Otvoriť odkaz</a>' +
        '<button type="button" class="btn ghost" data-copy="' + i + '">Kopírovať odkaz</button>' +
        '<button type="button" class="btn ghost" data-download="' + i + '">Stiahnuť QR</button>' +
        "</div>" +
        "</div>" +
        p.notes.map((w) => '<div class="alert warn">' + esc(w) + "</div>").join("") +
        "</article>",
    )
    .join("");

  $("preview").innerHTML = emailHtml(r);
  ($("plain") as HTMLTextAreaElement).value = emailText(r);
  $("copy-status").textContent = "";
  $("email").classList.remove("hidden");
  $("drop").classList.add("compact");
  $("drop-title").textContent = "Načítať iný súbor";
}

async function handleFile(file: File | undefined | null): Promise<void> {
  if (!file) return;
  try {
    const text = decodeXml(new Uint8Array(await file.arrayBuffer()));
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) {
      showErrors(["Súbor " + file.name + " nie je platné XML."]);
      return;
    }
    await render(parsePain001(doc, today()), file.name);
  } catch (e) {
    showErrors(["Súbor sa nepodarilo načítať: " + (e instanceof Error ? e.message : String(e))]);
  }
}

// ---------- File input: picker, drag and drop, and "open with" for the installed app ----------

$("file").addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  void handleFile(input.files?.[0]);
  input.value = "";
});
const drop = $("drop");
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());
drop.addEventListener("dragover", (e) => {
  e.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  void handleFile(e.dataTransfer?.files[0]);
});

interface LaunchParams {
  files: Array<{ getFile(): Promise<File> }>;
}
const lq = (window as unknown as { launchQueue?: { setConsumer(cb: (p: LaunchParams) => void): void } }).launchQueue;
lq?.setConsumer(async (params) => {
  if (params.files.length) await handleFile(await params.files[0].getFile());
});

// ---------- Copy and download ----------

function status(ok: boolean, msg: string): void {
  const s = $("copy-status");
  s.className = "status " + (ok ? "ok" : "bad");
  s.textContent = msg;
}

function copySelection(el: HTMLElement): boolean {
  const sel = window.getSelection();
  if (!sel) return false;
  const range = document.createRange();
  range.selectNodeContents(el);
  sel.removeAllRanges();
  sel.addRange(range);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  sel.removeAllRanges();
  return ok;
}

$("copy-rich").addEventListener("click", async () => {
  if (!current) return;
  const html = $("preview").innerHTML;
  const text = ($("plain") as HTMLTextAreaElement).value;
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]);
      status(true, "Skopírované aj s QR kódmi. Vložte do e-mailu (Ctrl+V).");
      return;
    }
  } catch {
    /* try the next method */
  }
  if (copySelection($("preview"))) {
    status(true, "Skopírované aj s QR kódmi. Vložte do e-mailu (Ctrl+V).");
    return;
  }
  status(false, "Prehliadač kopírovanie nepovolil. Označte náhľad nižšie myšou a stlačte Ctrl+C.");
});

$("copy-text").addEventListener("click", async () => {
  if (!current) return;
  const ta = $("plain") as HTMLTextAreaElement;
  try {
    await navigator.clipboard.writeText(ta.value);
    status(true, "Text skopírovaný. Vložte do e-mailu (Ctrl+V).");
    return;
  } catch {
    /* try the next method */
  }
  (ta.closest("details") as HTMLDetailsElement).open = true;
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  status(ok, ok ? "Text skopírovaný. Vložte do e-mailu (Ctrl+V)." : "Prehliadač kopírovanie nepovolil. Text je označený, stlačte Ctrl+C.");
});

/** File name with the payment number and amount, e.g. qr-platba-2-1030,50-EUR.png */
function qrFileName(p: ShownPayment, i: number): string {
  const amount = fmt(p.cents).replace(/ /g, "").replace("EUR", "");
  return "qr-platba-" + (i + 1) + "-" + amount + "-EUR.png";
}

function download(dataUrl: string, name: string): void {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

$("download-all").addEventListener("click", async () => {
  if (!current) return;
  for (const [i, p] of current.payments.entries()) {
    download(p.qrBig, qrFileName(p, i));
    // Browsers drop several downloads started in the same moment.
    await new Promise((r) => setTimeout(r, 300));
  }
  status(true, "QR kódy sa stiahli (" + current.payments.length + "). Priložte ich k e-mailu.");
});

$("cards").addEventListener("click", async (e) => {
  if (!current) return;
  const target = e.target as HTMLElement;
  const dl = target.closest<HTMLElement>("[data-download]");
  if (dl) {
    const i = Number(dl.dataset.download);
    download(current.payments[i].qrBig, qrFileName(current.payments[i], i));
    return;
  }
  const b = target.closest<HTMLElement>("[data-copy]");
  if (!b) return;
  const link = current.payments[Number(b.dataset.copy)].link;
  try {
    await navigator.clipboard.writeText(link);
    b.textContent = "Skopírované";
  } catch {
    b.textContent = "Nepodarilo sa";
  }
  setTimeout(() => {
    b.textContent = "Kopírovať odkaz";
  }, 2000);
});

// ---------- Offline: service worker, and an update bar for a new version ----------

$("app-version").textContent = __APP_VERSION__;

function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  // The first install also changes the controller (clients.claim); that is no reason to reload.
  const hadController = !!sw.controller;
  let reloading = false;
  sw.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener("load", async () => {
    try {
      const reg = await sw.register("sw.js", { updateViaCache: "none" });
      const offer = () => {
        if (reg.waiting && sw.controller) $("update-bar").hidden = false;
      };
      offer();
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w?.addEventListener("statechange", () => {
          if (w.state === "installed") offer();
        });
      });
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) void reg.update().catch(() => {});
      });
      $("update-btn").addEventListener("click", () => reg.waiting?.postMessage("skip-waiting"));
    } catch {
      /* offline support is optional */
    }
  });
}
registerServiceWorker();
