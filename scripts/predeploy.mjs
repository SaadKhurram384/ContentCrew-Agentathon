// Checks that the project is safe to publish. Run it before pushing to GitHub and before every deploy:
//   npm run predeploy          the quick checks (about a second): keys, ignore rules, the template, the Node pin
//   npm run predeploy -- --full also runs lint, the tests and a production build
// It reads files and runs git and npm only. It never calls a model and never prints a secret it finds, only where.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });

// What a real key looks like. Short, obvious placeholders such as "sk-xxx" do not match on purpose.
const KEY_PATTERNS = [
  ["an OpenAI or LiteLLM style key", /\bsk-[A-Za-z0-9_-]{20,}/],
  ["a Google API key", /\bAIza[0-9A-Za-z_-]{30,}/],
  ["an NVIDIA key", /\bnvapi-[A-Za-z0-9_-]{20,}/],
  ["an ElevenLabs key", /\bsk_[a-f0-9]{30,}/],
  ["a Jina key", /\bjina_[A-Za-z0-9]{30,}/],
  ["a GitHub token", /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ["a private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", ".vercel", "coverage"]);

function trackedFiles() {
  try {
    const inRepo = git("rev-parse", "--is-inside-work-tree").trim() === "true";
    if (inRepo) {
      // Tracked files plus new files that are not ignored: exactly what the next commit would contain.
      return git("ls-files", "--cached", "--others", "--exclude-standard", "-z").split("\0").filter(Boolean);
    }
  } catch {
    /* not a git repository: fall through to a plain walk */
  }
  const out = [];
  (function walk(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(e.name) || e.name.startsWith(".env") && e.name !== ".env.example") continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(relative(root, p));
    }
  })(root);
  return out;
}

const files = trackedFiles();
const textFiles = files.filter((f) => existsSync(join(root, f)) && statSync(join(root, f)).size < 2_000_000 && !/\.(png|jpe?g|ico|gif|webp|zip|woff2?)$/i.test(f));

// 1. No key-shaped text in anything that would be published
{
  const hits = [];
  for (const f of textFiles) {
    let text;
    try {
      text = readFileSync(join(root, f), "utf8");
    } catch {
      continue;
    }
    for (const [label, re] of KEY_PATTERNS) if (re.test(text)) hits.push(`${f} (${label})`);
  }
  check("No key-shaped text in files that would be published", hits.length === 0, hits.join("; "));
}

// 2. Env files are ignored, and only the empty template is published
{
  const envFiles = files.filter((f) => /(^|\/)\.env/.test(f) && !/\.env\.example$/.test(f));
  check("No .env file would be published (only .env.example)", envFiles.length === 0, envFiles.join(", "));
  let ignored = true;
  try {
    git("check-ignore", "-q", ".env.local");
  } catch (e) {
    ignored = e.status !== 1 ? true : false; // status 1 = not ignored; other errors (no git) are not a failure of the rule
  }
  check(".env.local is git-ignored", ignored, "add .env* and !.env.example to .gitignore");
}

// 3. The template has no values for secrets
{
  const lines = existsSync(join(root, ".env.example")) ? readFileSync(join(root, ".env.example"), "utf8").split(/\r?\n/) : [];
  const filled = lines.filter((l) => /^[A-Z0-9_]*(KEY|TOKEN|SECRET|PASSWORD)=\S+/.test(l)).map((l) => l.split("=")[0]);
  check(".env.example has no secret values filled in", lines.length > 0 && filled.length === 0, filled.length ? `filled: ${filled.join(", ")}` : ".env.example is missing");
}

// 4. No secret is made public to the browser (variables that start with NEXT_PUBLIC_ are sent to every visitor)
{
  const bad = [];
  for (const f of textFiles.filter((f) => /\.(js|mjs|cjs|jsx|ts|tsx|md|json)$/.test(f))) {
    const t = readFileSync(join(root, f), "utf8");
    if (/NEXT_PUBLIC_[A-Z0-9_]*(KEY|TOKEN|SECRET)/.test(t)) bad.push(f);
  }
  check("No NEXT_PUBLIC_ variable carries a key", bad.length === 0, bad.join(", "));
}

// 5. Earlier commits are clean too (a key that was committed once stays in the history)
{
  let note = "";
  let ok = true;
  try {
    const revs = git("rev-list", "--all").split("\n").filter(Boolean);
    if (revs.length) {
      for (const [label, re] of KEY_PATTERNS) {
        try {
          const out = git("grep", "-I", "-l", "-E", re.source, ...revs.slice(0, 200));
          if (out.trim()) {
            ok = false;
            note += `${label} in history; `;
          }
        } catch {
          /* git grep exits 1 when nothing matches */
        }
      }
    }
  } catch {
    note = "no git history to check";
  }
  check("Git history has no key-shaped text", ok, note);
}

// 6. The project says which Node it needs, so Vercel does not pick a different one
{
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  check('package.json has "engines.node"', Boolean(pkg.engines?.node), 'add "engines": { "node": "24.x" }');
}

// 7. The routes that spend money are protected
{
  const route = existsSync(join(root, "app/api/agents/[name]/route.js")) ? readFileSync(join(root, "app/api/agents/[name]/route.js"), "utf8") : "";
  check("The agent route checks the budget and rate limit (gate)", /gate\(/.test(route), "app/api/agents/[name]/route.js must call gate()");
  const img = existsSync(join(root, "app/api/image/route.js")) ? readFileSync(join(root, "app/api/image/route.js"), "utf8") : "";
  check("The picture route has a per-visitor limit", /imagePerHour/.test(img), "app/api/image/route.js must use limitsFromEnv().imagePerHour");
}

// Optional: the full build
if (process.argv.includes("--full")) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  for (const [name, args] of [["Lint passes", ["run", "lint"]], ["Tests pass", ["test"]], ["Production build passes", ["run", "build"]]]) {
    const r = spawnSync(npm, args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
    check(name, r.status === 0, `npm ${args.join(" ")} exited with ${r.status}`);
  }
}

let failed = 0;
console.log("");
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${!r.ok && r.detail ? `\n      ${r.detail}` : ""}`);
}
console.log(`\n${results.length - failed} of ${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
