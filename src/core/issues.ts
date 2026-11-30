/**
 * Problems found in a payment order, as codes. Each consumer shows its own
 * text; issueText() has the Slovak and English texts for the common case.
 */
export type Issue =
  // File level
  | { code: "NOT_PAIN001" }
  | { code: "UNSUPPORTED_VERSION"; namespace: string }
  | { code: "NO_PAYMENTS" }
  | { code: "COUNT_MISMATCH"; declared: number; actual: number }
  | { code: "CTRLSUM_MISMATCH"; declared: string; actualCents: number }
  // Payment level
  | { code: "IBAN_CHECKSUM" }
  | { code: "CURRENCY"; currency: string }
  | { code: "AMOUNT_INVALID"; amount: string }
  | { code: "AMOUNT_TOO_LONG"; max: number }
  | { code: "CREDITOR_MISSING" }
  | { code: "TRUNCATED"; field: "PI" | "CN" | "MSG"; max: number };

export type IssueCode = Issue["code"];

export type Lang = "sk" | "en";

const FIELD = {
  // Slovak needs the gender of each noun, so these are whole sentences.
  sk: {
    PI: "Identifikácia platby je dlhšia ako {max} znakov, skrátená.",
    CN: "Meno príjemcu je dlhšie ako {max} znakov, skrátené.",
    MSG: "Správa je dlhšia ako {max} znakov, skrátená.",
  },
  en: { PI: "Payment reference", CN: "Creditor name", MSG: "Message" },
} as const;

export function issueText(issue: Issue, lang: Lang = "en"): string {
  if (lang === "sk") {
    switch (issue.code) {
      case "NOT_PAIN001":
        return "Súbor nie je platobný príkaz vo formáte SEPA XML (pain.001).";
      case "UNSUPPORTED_VERSION":
        return "Verzia platobného príkazu " + issue.namespace.split(":").pop() + " nie je podporovaná. Podporované sú pain.001.001.03 a pain.001.001.09.";
      case "NO_PAYMENTS":
        return "Súbor neobsahuje žiadnu platbu.";
      case "COUNT_MISMATCH":
        return "Počet platieb nesedí: hlavička uvádza " + issue.declared + ", v súbore je " + issue.actual + ".";
      case "CTRLSUM_MISMATCH":
        return "Kontrolný súčet v hlavičke (" + issue.declared + ") nesedí so súčtom platieb.";
      case "IBAN_CHECKSUM":
        return "IBAN príjemcu nemá platný kontrolný súčet.";
      case "CURRENCY":
        return "Mena " + issue.currency + " nie je podporovaná, odkaz payme vie len EUR.";
      case "AMOUNT_INVALID":
        return "Suma " + issue.amount + " nie je platná.";
      case "AMOUNT_TOO_LONG":
        return "Suma je dlhšia ako " + issue.max + " znakov, štandard payme ju nepovolí.";
      case "CREDITOR_MISSING":
        return "Chýba meno príjemcu, štandard payme ho vyžaduje.";
      case "TRUNCATED":
        return FIELD.sk[issue.field].replace("{max}", String(issue.max));
    }
  }
  switch (issue.code) {
    case "NOT_PAIN001":
      return "The file is not a SEPA XML payment order (pain.001).";
    case "UNSUPPORTED_VERSION":
      return `Payment order version ${issue.namespace.split(":").pop()} is not supported. Supported: pain.001.001.03 and pain.001.001.09.`;
    case "NO_PAYMENTS":
      return "The file has no payments.";
    case "COUNT_MISMATCH":
      return `The header says ${issue.declared} payments, the file has ${issue.actual}.`;
    case "CTRLSUM_MISMATCH":
      return `The header control sum (${issue.declared}) does not match the payments.`;
    case "IBAN_CHECKSUM":
      return "Creditor IBAN has an invalid checksum.";
    case "CURRENCY":
      return `Currency ${issue.currency} is not supported: payme links are EUR only.`;
    case "AMOUNT_INVALID":
      return `Amount ${issue.amount} is not valid.`;
    case "AMOUNT_TOO_LONG":
      return `Amount is longer than ${issue.max} characters, which payme does not allow.`;
    case "CREDITOR_MISSING":
      return "Creditor name is missing; payme requires it.";
    case "TRUNCATED":
      return `${FIELD.en[issue.field]} is longer than ${issue.max} characters, cut.`;
  }
}
