# Security

## Report a problem

Open a private report: GitHub -> Security -> "Report a vulnerability" on this repository.

## How a release happens

A version reaches npm only one way: a push to `main` that changes `version` in `package.json`. Then [`release.yml`](.github/workflows/release.yml) builds, tests and publishes it.

- **No npm token.** The package uses npm trusted publishing (OIDC). No workflow and no repository secret holds an npm token.
- **Only `main`.** The publish job runs in the GitHub environment `npm`, which allows only the branch `main`. The npm trusted publisher names this workflow file and this environment. A workflow on another branch, a tag or a pull request cannot publish.
- **No tag trigger.** A tag can point at a commit that is not on `main`, so no workflow publishes on a tag.
- **Small publish job.** Only the publish job has `id-token: write`. It installs no dependencies and runs no package scripts. It publishes the tarball that the build job made.
- **Pinned actions.** Every action is pinned by its full commit SHA, and the repository allows only GitHub-owned actions.
- **Provenance.** Every version has an npm provenance attestation. [`scripts/verify-release.sh`](scripts/verify-release.sh) checks that it names this repository, `release.yml` and `refs/heads/main`.
- **Branch protection.** A ruleset blocks force pushes to `main` and its deletion.

`0.0.0` is a placeholder without code. It was published by hand once, because npm can set up trusted publishing only for a package that exists.
