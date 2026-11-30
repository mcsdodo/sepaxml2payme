import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DOMParser } from "@xmldom/xmldom";
import {
  bysquareModel,
  decodeXml,
  detectPain001,
  ibanOk,
  issueText,
  parsePain001,
  type XDocument,
} from "../src/core/index.js";

const TODAY = "20261029";
const fixture = (path: string) => readFileSync(new URL(`./fixtures/${path}`, import.meta.url));
const doc = (path: string) =>
  new DOMParser().parseFromString(decodeXml(fixture(path)), "text/xml") as unknown as XDocument;
const parse = (path: string) => parsePain001(doc(path), TODAY);

// Generated from the personal-assistant implementation (the reference) on the
// v03 fixtures. Both versions must give the same links byte for byte.
const EXPECTED_LINKS: Record<string, string[]> = {
  "one-payment": [
    "https://payme.sk/2/p/PME?IBAN=SK7111000000001234567890&AM=120.00&CC=EUR&PI=%2FVS112026%2FSS0%2FKS0000&MSG=preddavok+na+stravu&CN=Novak+Jan%2C+Ing."
  ],
  "four-payments": [
    "https://payme.sk/2/p/PME?IBAN=SK6609000000005012345678&AM=1000.00&CC=EUR&PI=%2FVS1234567890%2FSS092026%2FKS3118&MSG=socialne+poistenie&CN=Example+Social+Insurance",
    "https://payme.sk/2/p/PME?IBAN=SK8702000000004433221100&AM=400.00&CC=EUR&PI=%2FVS9876543210%2FSS202609%2FKS3558&MSG=zdravotne+poistenie&CN=Example+Health+Insurer%2C+a.s.",
    "https://payme.sk/2/p/PME?IBAN=SK7111000000001234567890&AM=2000.00&CC=EUR&PI=%2FVS092026%2FSS0%2FKS0138&MSG=mzda&CN=Novak+Jan%2C+Ing.",
    "https://payme.sk/2/p/PME?IBAN=SK0375000000009988776655&AM=150.00&CC=EUR&MSG=faktura+za+uctovnictvo&CN=Example+Accounting%2C+s.r.o."
  ],
  "three-payments-future": [
    "https://payme.sk/2/p/PME?IBAN=SK6609000000005012345678&AM=2000.00&CC=EUR&DT=20261215&PI=%2FVS1111111111%2FSS0%2FKS0000&MSG=DPH+09%2F2026+xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx&CN=Example+Tax+Office+-+VAT",
    "https://payme.sk/2/p/PME?IBAN=SK7111000000001234567890&AM=80.00&CC=EUR&DT=20261215&PI=%2FVS092026%2FSS0%2FKS0000&MSG=stravne&CN=Novak+Jan%2C+Ing.",
    "https://payme.sk/2/p/PME?IBAN=SK7111000000001234567890&AM=10.00&CC=EUR&DT=20261215&PI=%2FVS092026%2FSS0%2FKS0000&MSG=stravne+%26+doplatok+%3C1%3E&CN=Novak+Jan%2C+Ing."
  ],
  "bad-checks": [
    "https://payme.sk/2/p/PME?IBAN=SK7111000000001234567890&AM=10.00&CC=EUR&PI=%2FVS1%2FSS0%2FKS0000&MSG=ok&CN=Good+Payee",
    "https://payme.sk/2/p/PME?IBAN=SK7111000000001234567891&AM=20.00&CC=EUR&PI=%2FVS2%2FSS0%2FKS0000&MSG=bad+iban&CN=Bad+Iban+Payee"
  ]
};

describe("payme links: same for .03 and .09", () => {
  for (const [name, links] of Object.entries(EXPECTED_LINKS)) {
    for (const v of ["v03", "v09"]) {
      it(`${v}/${name}`, () => {
        expect(parse(`${v}/${name}.xml`).payments.map((p) => p.link)).toEqual(links);
      });
    }
  }
  it("v09 with a DtTm execution date and a structured address", () => {
    expect(parse("v09/one-payment-structured.xml").payments.map((p) => p.link)).toEqual(EXPECTED_LINKS["one-payment"]);
  });
});

describe("version detection", () => {
  it("finds .03 and .09", () => {
    expect(parse("v03/one-payment.xml").version).toBe("pain.001.001.03");
    expect(parse("v09/one-payment.xml").version).toBe("pain.001.001.09");
  });

  it("an unknown pain.001 version is an error with the namespace, not an empty result", () => {
    const r = parse("unsupported-v12.xml");
    expect(r.version).toBeNull();
    expect(r.payments).toEqual([]);
    expect(r.errors).toEqual([
      { code: "UNSUPPORTED_VERSION", namespace: "urn:iso:std:iso:20022:tech:xsd:pain.001.001.12" },
    ]);
    expect(detectPain001(doc("unsupported-v12.xml"))).toEqual({
      kind: "unsupported",
      namespace: "urn:iso:std:iso:20022:tech:xsd:pain.001.001.12",
    });
  });

  it("another ISO 20022 document is not a payment order", () => {
    expect(detectPain001(doc("not-pain.xml"))).toEqual({ kind: "other" });
    expect(parse("not-pain.xml").errors).toEqual([{ code: "NOT_PAIN001" }]);
    expect(parsePain001(null, TODAY).errors).toEqual([{ code: "NOT_PAIN001" }]);
  });

  it("accepts the root element as well as the document", () => {
    const d = doc("v09/one-payment.xml");
    expect(parsePain001(d.documentElement, TODAY).payments).toHaveLength(1);
  });
});

describe("fields and checks", () => {
  for (const v of ["v03", "v09"]) {
    it(`${v}: payer, symbols, BIC and address`, () => {
      const r = parse(`${v}/one-payment.xml`);
      expect(r.errors).toEqual([]);
      expect(r.totalCents).toBe(12000);
      expect(r.payers[0]).toEqual({ name: "Example Company s. r. o.", iban: "SK7811000000001111111111", date: "20261029" });
      const p = r.payments[0];
      expect([p.vs, p.ss, p.ks]).toEqual(["112026", "0", "0000"]);
      expect(p.creditor).toBe("Novak Jan, Ing.");
      expect(p.bic).toBe("TATRSKBX");
      expect([p.street, p.city]).toEqual(["Hlavna 1", "Kosice, 04001"]);
      expect(p.warnings).toEqual([]);
    });
  }

  it("v09 structured address and DtTm give the same fields as AdrLine and Dt", () => {
    const p = parse("v09/one-payment-structured.xml").payments[0];
    expect([p.street, p.city, p.dueDate]).toEqual(["Hlavna 1", "Kosice, 04001", "20261029"]);
  });

  it("v09 hybrid address (TwnNm with the street in AdrLine) keeps the street", () => {
    const p = parse("v09/one-payment-hybrid.xml").payments[0];
    expect([p.street, p.city]).toEqual(["Hlavna 1", "Kosice, 04001"]);
  });

  it("a message split over two Ustrd elements is joined with a space", () => {
    const p = parse("v09/one-payment-hybrid.xml").payments[0];
    expect(p.message).toBe("preddavok na stravu");
    expect(p.link).toBe(EXPECTED_LINKS["one-payment"][0]);
  });

  it("NOTPROVIDED reference gives no PI and no symbols", () => {
    const p = parse("v03/four-payments.xml").payments[3];
    expect(p.reference).toBe("");
    expect([p.vs, p.ss, p.ks]).toEqual(["", "", ""]);
  });

  it("a future execution date becomes DT, a long message is cut with a warning", () => {
    const p = parse("v09/three-payments-future.xml").payments[0];
    expect(p.link).toContain("&DT=20261215&");
    expect(p.message.length).toBe(140);
    expect(p.warnings).toEqual([{ code: "TRUNCATED", field: "MSG", max: 140 }]);
  });

  it("wrong control sum, wrong count and a bad IBAN are reported, every payment is kept", () => {
    const r = parse("v03/bad-checks.xml");
    expect(r.payments).toHaveLength(2);
    expect(r.errors).toEqual([
      { code: "COUNT_MISMATCH", declared: 3, actual: 2 },
      { code: "CTRLSUM_MISMATCH", declared: "999.99", actualCents: 3000 },
    ]);
    expect(r.payments[0].warnings).toEqual([]);
    expect(r.payments[1].warnings).toEqual([{ code: "IBAN_CHECKSUM" }]);
  });

  it("IBAN checksum", () => {
    expect(ibanOk("SK7111000000001234567890")).toBe(true);
    expect(ibanOk("SK7111000000001234567891")).toBe(false);
  });

  it("bysquare model carries the symbols, the note and the address", () => {
    const m = bysquareModel(parse("v09/one-payment.xml").payments[0], TODAY).payments[0];
    expect(m).toMatchObject({
      type: 1,
      amount: 120,
      currencyCode: "EUR",
      variableSymbol: "112026",
      specificSymbol: "0",
      constantSymbol: "0000",
      paymentNote: "preddavok na stravu",
      beneficiary: { name: "Novak Jan, Ing.", street: "Hlavna 1", city: "Kosice, 04001" },
      bankAccounts: [{ iban: "SK7111000000001234567890", bic: "TATRSKBX" }],
    });
    expect(m.paymentDueDate).toBeUndefined();
  });
});

describe("decodeXml", () => {
  it("decodes UTF-8 and refuses an encoding the runtime cannot decode", () => {
    expect(decodeXml(new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?><a>ž</a>'))).toContain("<a>ž</a>");
    expect(decodeXml(new TextEncoder().encode("<a>ž</a>"))).toBe("<a>ž</a>");
    expect(() => decodeXml(new TextEncoder().encode('<?xml version="1.0" encoding="x-nonsense"?><a/>'))).toThrow(
      "Unsupported XML encoding",
    );
  });
});

describe("issueText", () => {
  it("keeps the English texts that personal-assistant shows today", () => {
    expect(issueText({ code: "IBAN_CHECKSUM" })).toBe("Creditor IBAN has an invalid checksum.");
    expect(issueText({ code: "TRUNCATED", field: "MSG", max: 140 })).toBe("Message is longer than 140 characters, cut.");
    expect(issueText({ code: "COUNT_MISMATCH", declared: 3, actual: 2 })).toBe("The header says 3 payments, the file has 2.");
  });

  it("has Slovak texts", () => {
    expect(issueText({ code: "IBAN_CHECKSUM" }, "sk")).toBe("IBAN príjemcu nemá platný kontrolný súčet.");
    expect(issueText({ code: "TRUNCATED", field: "CN", max: 70 }, "sk")).toBe("Meno príjemcu je dlhšie ako 70 znakov, skrátené.");
    expect(issueText({ code: "UNSUPPORTED_VERSION", namespace: "urn:iso:std:iso:20022:tech:xsd:pain.001.001.12" }, "sk")).toContain(
      "pain.001.001.12",
    );
  });
});
