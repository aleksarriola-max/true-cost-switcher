// Build guard (Spec v2, section 10, rule 1): a secret key in client code stops the build.
// Scans what ships to the browser: index.html, src/, public/ and any local .env files.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = ["index.html", "src", "public", ".env", ".env.local", ".env.production"];
const problems = [];

function* files(p) {
  let st;
  try { st = statSync(p); } catch { return; }
  if (st.isDirectory()) for (const f of readdirSync(p)) yield* files(join(p, f));
  else yield p;
}

function jwtRole(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return payload.role;
  } catch { return null; }
}

for (const r of roots) {
  for (const f of files(r)) {
    const text = readFileSync(f, "utf8");
    if (/service_role/i.test(text)) problems.push(`${f}: mentions service_role`);
    if (/CLOUDFLARE_API_TOKEN|CF_API_TOKEN|CLOUDFLARE_API_KEY/.test(text)) problems.push(`${f}: names a Cloudflare credential variable`);
    if (/cfut_[A-Za-z0-9]{20,}/.test(text)) problems.push(`${f}: contains a Cloudflare API token`);
    for (const m of text.matchAll(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g)) {
      if (jwtRole(m[0]) === "service_role") problems.push(`${f}: contains a service-role token`);
    }
    if (/sk_(live|test)_[A-Za-z0-9]{10,}|api[_-]?secret\s*[:=]\s*['"]?[A-Za-z0-9]{16,}/i.test(text)) {
      problems.push(`${f}: looks like a secret API key`);
    }
  }
}

if (problems.length) {
  console.error("Secret key found in client code. Remove it and rotate the key:\n" + problems.map((p) => "  " + p).join("\n"));
  process.exit(1);
}
console.log("No secret keys found in client code.");
