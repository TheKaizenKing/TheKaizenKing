// Draws one card per repository listed in conf/projects.json, in light and dark.
//   node scripts/render-cards.mjs conf/projects.json dist/cards
//
// Each card can show how many pull requests are open. That needs a read-only token,
// because most of these repositories are private:
//   PR_TOKEN_<OWNER>  a token for one owner, e.g. PR_TOKEN_GEMBA_GROUP
//   PR_TOKEN          a single token used for any owner without its own
// With no token for a repository, its card is drawn without a count. Tokens are never printed.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [, , confFile = "conf/projects.json", outDir = "dist/cards"] = process.argv;
const sections = JSON.parse(readFileSync(confFile, "utf8"));

const THEMES = {
  light: { fill: "#F8F7FA", stroke: "#E5E0EB", text: "#1F2328", muted: "#59636E", accent: "#79259B" },
  dark: { fill: "#161B22", stroke: "#30363D", text: "#F0F6FC", muted: "#9198A1", accent: "#D175E6" },
};
const FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif';
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function tokenFor(owner) {
  return process.env[`PR_TOKEN_${owner.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`] || process.env.PR_TOKEN || "";
}

async function openPullRequests(owner, name) {
  const token = tokenFor(owner);
  if (!token) return { count: null, why: "no token" };
  try {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-cards" },
      body: JSON.stringify({
        query: "query($o:String!,$n:String!){repository(owner:$o,name:$n){pullRequests(states:OPEN){totalCount}}}",
        variables: { o: owner, n: name },
      }),
    });
    if (!res.ok) return { count: null, why: `GitHub answered ${res.status}` };
    const count = (await res.json())?.data?.repository?.pullRequests?.totalCount;
    return typeof count === "number" ? { count, why: "counted" } : { count: null, why: "token cannot read it" };
  } catch {
    return { count: null, why: "request failed" };
  }
}

function wrap(text, max) {
  const lines = [];
  let cur = "";
  for (const word of text.split(" ")) {
    if ((cur + " " + word).trim().length > max) { lines.push(cur); cur = word; } else cur = (cur + " " + word).trim();
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 2);
}

function card(repo, count, theme) {
  const t = THEMES[theme], W = 410, H = 124, pw = 54;
  const label = count === null ? "" : count === 0 ? "No open pull requests" : `${count} open pull request${count === 1 ? "" : "s"}`;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(repo.name)}: ${esc(repo.desc)}${label ? " " + label + "." : ""}">\n`;
  s += `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" fill="${t.fill}" stroke="${t.stroke}"/>\n`;
  s += `<rect x="0.5" y="16" width="4" height="${H - 32}" rx="2" fill="${t.accent}"/>\n`;
  s += `<text x="20" y="32" font-family='${FONT}' font-size="15" font-weight="600" fill="${t.accent}">${esc(repo.name)}</text>\n`;
  s += `<rect x="${W - 16 - pw}" y="17" width="${pw}" height="20" rx="10" fill="none" stroke="${t.stroke}"/>\n`;
  s += `<text x="${W - 16 - pw / 2}" y="31" text-anchor="middle" font-family='${FONT}' font-size="11" fill="${t.muted}">Private</text>\n`;
  s += `<text x="20" y="50" font-family='${FONT}' font-size="11" fill="${t.muted}">${esc(repo.owner)}</text>\n`;
  wrap(repo.desc, 60).forEach((line, i) => { s += `<text x="20" y="${72 + i * 17}" font-family='${FONT}' font-size="12.5" fill="${t.text}">${esc(line)}</text>\n`; });
  if (repo.live) {
    s += `<circle cx="24" cy="${H - 15}" r="4" fill="${t.accent}"/>\n`;
    s += `<text x="34" y="${H - 11}" font-family='${FONT}' font-size="11" fill="${t.muted}">${esc(repo.live)}</text>\n`;
  }
  if (label) s += `<text x="${W - 16}" y="${H - 11}" text-anchor="end" font-family='${FONT}' font-size="11" font-weight="${count ? 600 : 400}" fill="${count ? t.accent : t.muted}">${label}</text>\n`;
  return s + "</svg>\n";
}

mkdirSync(outDir, { recursive: true });
for (const section of sections) {
  for (const repo of section.repos) {
    const { count, why } = await openPullRequests(repo.owner, repo.name);
    console.log(`${repo.owner}/${repo.name}: ${count === null ? "no count (" + why + ")" : count + " open"}`);
    for (const theme of ["light", "dark"]) writeFileSync(join(outDir, `${repo.name}${theme === "dark" ? "-dark" : ""}.svg`), card(repo, count, theme));
  }
}
