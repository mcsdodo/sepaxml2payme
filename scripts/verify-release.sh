#!/usr/bin/env bash
# Check that an npm version of sepaxml2payme was built by release.yml on main.
#
#   scripts/verify-release.sh 0.1.0
#
# 1. npm audit signatures: verifies the registry signature and the Sigstore
#    provenance of the installed version (cryptographic check).
# 2. Reads the SLSA provenance and requires repository mcsdodo/sepaxml2payme,
#    workflow .github/workflows/release.yml and ref refs/heads/main, and that
#    the attested digest is the digest of the tarball on the registry.
# Needs node and npm. Installs with --ignore-scripts into a temp folder.
set -euo pipefail

NAME=sepaxml2payme
VERSION="${1:?usage: $0 <version>}"
REPO=https://github.com/mcsdodo/sepaxml2payme
WORKFLOW=.github/workflows/release.yml
REF=refs/heads/main

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

echo "== npm audit signatures ($NAME@$VERSION)"
(
  cd "$tmp"
  npm init -y >/dev/null
  npm install --prefer-online --ignore-scripts --no-audit --no-fund --save-exact "$NAME@$VERSION" >/dev/null
  npm audit signatures
)

echo "== provenance"
curl -fsS "https://registry.npmjs.org/-/npm/v1/attestations/$NAME@$VERSION" > "$tmp/att.json"
curl -fsS "https://registry.npmjs.org/$NAME/$VERSION" > "$tmp/meta.json"
node - "$tmp/att.json" "$tmp/meta.json" "$NAME" "$VERSION" "$REPO" "$WORKFLOW" "$REF" <<'JS'
const fs = require("fs");
const [att, meta, name, version, repo, workflow, ref] = process.argv.slice(2);
const a = JSON.parse(fs.readFileSync(att, "utf8"));
const m = JSON.parse(fs.readFileSync(meta, "utf8"));
const prov = (a.attestations || []).find((x) => String(x.predicateType).startsWith("https://slsa.dev/provenance/"));
if (!prov) throw new Error("no SLSA provenance attestation");
const st = JSON.parse(Buffer.from(prov.bundle.dsseEnvelope.payload, "base64").toString("utf8"));
const wf = st.predicate.buildDefinition.externalParameters.workflow;
const subject = st.subject.find((s) => s.name === `pkg:npm/${name}@${version}`);
const fail = [];
if (!subject) fail.push(`no subject pkg:npm/${name}@${version}`);
if (wf.repository !== repo) fail.push(`repository ${wf.repository}, expected ${repo}`);
if (wf.path !== workflow) fail.push(`workflow ${wf.path}, expected ${workflow}`);
if (wf.ref !== ref) fail.push(`ref ${wf.ref}, expected ${ref}`);
const integrity = m.dist && m.dist.integrity;
const sha512 = integrity && integrity.startsWith("sha512-") ? Buffer.from(integrity.slice(7), "base64").toString("hex") : null;
if (subject && subject.digest.sha512 !== sha512) fail.push("attested digest does not match the registry tarball");
const commit = (st.predicate.buildDefinition.resolvedDependencies || [])[0];
console.log(`repository ${wf.repository}`);
console.log(`workflow   ${wf.path}`);
console.log(`ref        ${wf.ref}`);
console.log(`commit     ${commit ? commit.digest.gitCommit : "?"}`);
console.log(`integrity  ${integrity}`);
if (fail.length) {
  console.error("FAIL: " + fail.join("; "));
  process.exit(1);
}
console.log("OK: built by release.yml on main");
JS
