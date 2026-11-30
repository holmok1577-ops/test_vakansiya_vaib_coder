import { mkdir, writeFile } from "node:fs/promises";
import { mergeData } from "./merge.mjs";

const TOKEN = process.env.OOOBS_TOKEN || "ooobs-task-2026";
const BASE_URL = "https://test.ooobs.ru/api/v3";

async function getPage(source, page) {
  const response = await fetch(`${BASE_URL}/${source}?page=${page}`, {
    headers: { "X-Auth-Token": TOKEN },
    signal: AbortSignal.timeout(20_000)
  });
  if (!response.ok) throw new Error(`${source} page ${page}: HTTP ${response.status}`);
  return response.json();
}

async function fetchAll(source) {
  const first = await getPage(source, 1);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.total_pages - 1) }, (_, index) => getPage(source, index + 2))
  );
  return [first, ...rest].flatMap(page => page.items);
}

const [crm, erp] = await Promise.all([fetchAll("crm"), fetchAll("erp")]);
let sharedContacts = [];
const result = mergeData(crm, erp, { onSharedContacts: contacts => { sharedContacts = contacts; } });
await mkdir("public", { recursive: true });
await writeFile("public/result.json", `${JSON.stringify(result, null, 2)}\n`);
await writeFile("public/traps.json", `${JSON.stringify(sharedContacts, null, 2)}\n`);
await writeFile("public/index.html", "<!doctype html><meta charset=utf-8><title>CRM + 1C merge</title><a href=\"result.json\">result.json</a>\n");
console.log(JSON.stringify({ stats: result.stats, shared_contacts: sharedContacts }));
