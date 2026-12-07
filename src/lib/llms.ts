import { API, MCP_TOOLS } from "./api-catalog";
import { ENDPOINTS_USED } from "./endpoints";
import { SITE } from "./site";

const RULES = [
  "PULSE checks data; it is not investment advice and never places trades.",
  "Token data comes from the CoinMarketCap Pro API. Listed-share prices come from outside CMC and are labelled `external`, never `verified`.",
  "Every number carries a receipt: endpoint, field, CMC timestamp, retrieval time, credits and a SHA-256 of the response. `/api/evidence` returns that exact response.",
  "Live checks are fetched per request. The Reopen Ledger and bell gap are rebuilt after each US open (14:45 UTC weekdays); `builtAt` says when.",
  "Missing values are null, never zero. Treat `NO_PRICE` as unknown, not as a price of 0.",
];

/** llms.txt (llmstxt.org format): what PULSE is, how to use it, where everything lives. */
export function llmsTxt(full = false): string {
  const out: string[] = [
    `# ${SITE.name}`,
    "",
    `> ${SITE.description}`,
    "",
    `Base URL: ${SITE.url}`,
    "",
    "Rules for agents:",
    ...RULES.map((r) => `- ${r}`),
    "",
    "## API",
    ...API.map((a) => `- [${a.path}](${SITE.url}${a.example}): ${a.summary}`),
    "",
    "## MCP",
    "Install the stdio server (tools call this site's API; the CMC key stays on the server):",
    "",
    "```bash",
    `git clone ${SITE.repo} && cd PULSE && npm ci`,
    `claude mcp add pulse -e PULSE_URL=${SITE.url} -- node mcp/server.mjs`,
    "```",
    "",
    ...MCP_TOOLS.map(([n, d]) => `- \`${n}\`: ${d}`),
    "",
    "## Pages",
    `- [Home](${SITE.url}/): a live AfterBell check and the closed-market story`,
    `- [Reopen Ledger](${SITE.url}/ledger): every closed-market price graded against the next open`,
    `- [Tesla Passport](${SITE.url}/passport/14): an example asset page with the pre-trade check`,
    `- [Developer guide](${SITE.url}/developers)`,
    "",
    "## Optional",
    `- [OpenAPI 3.1](${SITE.url}/openapi.json)`,
    `- [Full API reference for agents](${SITE.url}/llms-full.txt)`,
    `- [Source code](${SITE.repo})`,
  ];
  if (!full) return out.join("\n") + "\n";

  const ref: string[] = ["", "## API reference", ""];
  for (const a of API) {
    ref.push(`### GET ${a.path}`, "", a.description, "");
    if (a.params.length) {
      ref.push("| Param | Required | Description |", "|---|---|---|");
      for (const p of a.params) ref.push(`| \`${p.name}\` | ${p.required ? "yes" : "no"} | ${p.description}${p.enum ? ` One of: ${p.enum.join(", ")}.` : ""} |`);
      ref.push("");
    }
    ref.push("```bash", `curl -s "${SITE.url}${a.example}"`, "```", "");
  }
  ref.push(
    "### Errors",
    "",
    'Errors are JSON: `{"error":{"kind","title","detail"}}` with kinds bad_request (400), not_found (404), rate_limited (429), forbidden (502: endpoint not on the CMC plan), timeout (504), unavailable (502).',
    "",
    "## CoinMarketCap endpoints PULSE calls",
    "",
    ...ENDPOINTS_USED.map((e) => `- \`${e.path}\` (${e.name}): ${e.use}`),
    ""
  );
  return out.join("\n") + "\n" + ref.join("\n");
}
