# sepaxml2payme

Public repo, MIT. Core library (`src/core/`, published to npm), web app (`index.html`, `src/web/`, GitHub Pages).

## Rules

- **Fixtures are fictional.** Never commit a real payment order, a real IBAN, real amounts or real symbols. Real files contain salaries and insurance payments.
- **The core has no runtime dependencies.** It takes a parsed `Document`. QR rendering, `bysquare` and XML parsing stay in the consumers.
- **Releases come only from `release.yml` on `main`.** Do not add an npm token, a tag trigger, `pull_request_target`, or `id-token: write` to any other job. Read SECURITY.md before you change a workflow.
- **A release is a version bump on `main`.** `release.yml` publishes when `package.json` has a version that npm does not have yet. Bump the version and push. Then run `scripts/verify-release.sh <version>`.
- **Pin actions by full SHA.** The repository setting requires it.
- **New dependencies:** exact versions, at least 14 days old.
- **Warnings are codes.** Add a new `Issue` code with its Slovak and English text in `src/core/issues.ts`. Do not put text in `pain001.ts`.

## Consumers

- The web app in this repo (Slovak texts).
- personal-assistant (private monorepo), which pins an exact version and runs `scripts/verify-release.sh` before an upgrade.
