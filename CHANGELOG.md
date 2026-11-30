# Changelog

## Unreleased

Web app only. The npm package did not change.

- Colors: black and orange instead of green. Orange fills carry near-black text (white on orange fails WCAG AA), orange text uses a darker orange, and only the main action in each area is orange. Warnings are gold, so they do not look like the accent. QR codes stay black on white.
- New icon: a black QR code on an orange card.

## 0.1.0 - 2026-11-30

First release.

- Library: `parsePain001` reads SEPA XML payment orders in `pain.001.001.03` and `pain.001.001.09` and returns payme links (Payment Link Standard 2.0) and the PAY by square data for each payment. An unknown `pain.001` version is an error with its namespace. No runtime dependencies.
- Checks: `NbOfTxs`, `CtrlSum`, the IBAN checksum, EUR only, and the payme field limits. They are codes, with Slovak and English texts in `issueText`.
- Addresses: unstructured (`AdrLine`), structured (`StrtNm`, `TwnNm`, ...) and hybrid.
- Web app at <https://mcsdodo.github.io/sepaxml2payme/>: copy an email with QR codes, copy plain text, download QR codes as PNG files. Works offline, and opens XML files in the installed app.
- Releases come only from `release.yml` on `main`, with npm trusted publishing and provenance.
