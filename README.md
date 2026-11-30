# sepaxml2payme

Turns a SEPA XML payment order (ISO 20022 `pain.001`) into payment links and QR codes for Slovak banking apps:

- a **payme** link for each payment (Payment Link Standard 2.0 of the Slovak Banking Association). On a phone, the link opens the filled-in payment order in the bank app.
- the data for a **PAY by square** QR code, the QR standard that Slovak bank apps scan.

Accounting programs export these files for import into internet banking. Supported versions: `pain.001.001.03` and `pain.001.001.09`.

**Web app: <https://mcsdodo.github.io/sepaxml2payme/>** (Slovak). Open the XML file, check the payments, then copy the result into an email or download the QR codes as PNG files. The file is processed in the browser only. Nothing is sent to a server, and the app works offline after the first visit.

## npm package

```sh
npm install sepaxml2payme
```

The package has no runtime dependencies. You parse the XML yourself: `DOMParser` in a browser, or `@xmldom/xmldom` in Node and Bun.

```ts
import { DOMParser } from "@xmldom/xmldom";
import { decodeXml, parsePain001, issueText } from "sepaxml2payme";

const doc = new DOMParser().parseFromString(decodeXml(bytes), "text/xml");
const result = parsePain001(doc, "20261130"); // today as YYYYMMDD

for (const e of result.errors) console.log(issueText(e, "en")); // or "sk"
for (const p of result.payments) {
  console.log(p.creditor, p.amount, p.link);
  for (const w of p.warnings) console.log("  ", issueText(w, "en"));
}
```

### What you get

| Function | Result |
|---|---|
| `parsePain001(doc, today)` | `{ version, payers, payments, totalCents, errors }`. Never throws on bad content. |
| `detectPain001(doc)` | `supported` (with the version), `unsupported` (a `pain.001` version this package does not read, with its namespace) or `other`. |
| `bysquareModel(payment, today)` | The input for `encode()` of the [`bysquare`](https://www.npmjs.com/package/bysquare) package. |
| `paymeLink(payment, today)` | The payme link. `parsePain001` already sets `payment.link`. |
| `decodeXml(bytes)` | Text from the bytes, by the encoding in the XML declaration. Throws on an encoding the runtime cannot decode. |
| `issueText(issue, "sk" \| "en")` | A text for an error or a warning code. |

### Checks

The checks never drop a payment. They are reported as codes:

- file: `NOT_PAIN001`, `UNSUPPORTED_VERSION`, `NO_PAYMENTS`, `COUNT_MISMATCH` (`NbOfTxs`), `CTRLSUM_MISMATCH` (`CtrlSum`)
- payment: `IBAN_CHECKSUM` (mod 97), `CURRENCY` (payme is EUR only), `AMOUNT_INVALID`, `AMOUNT_TOO_LONG`, `CREDITOR_MISSING`, `TRUNCATED` (payme limits: `PI` 35, `CN` 70, `MSG` 140 characters)

### What the link does not carry

The payer account. The payme standard and PAY by square have no payer field, so the payer picks the account in the bank app. `ReqdExctnDt` (the requested execution date) becomes the payme `DT` and the PAY by square due date only when it is after `today`.

## Releases

Every version on npm is built and published by [`release.yml`](.github/workflows/release.yml) on the `main` branch, with npm trusted publishing and provenance. See [SECURITY.md](SECURITY.md). To check a version:

```sh
scripts/verify-release.sh 0.1.0
```

## Development

```sh
npm ci --ignore-scripts
npm test
npm run dev      # the web app
npm run build    # type check, library (dist/) and web app (site/)
```

The test fixtures are fictional. Do not add real payment orders to this repository.

## License

MIT
