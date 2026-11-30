import test from "node:test";
import assert from "node:assert/strict";
import { mergeData, normalizeEmail, normalizePhone } from "../src/merge.mjs";

test("normalizes Russian contacts", () => {
  assert.equal(normalizePhone("8 (999) 123-45-67"), "+79991234567");
  assert.equal(normalizePhone("123"), null);
  assert.equal(normalizeEmail(" IVAN@X.RU "), "ivan@x.ru");
});

test("merges transitively, drops spam, and excludes shared contacts", () => {
  const common = "+74950000000";
  const crm = [
    { name: "Old", phone: "89991234567", email: "a@x.ru", amount: 100, updated_at: "2026-01-01", status: "new" },
    { name: "New", phone: "89997654321", email: "A@X.RU", amount: 200, updated_at: "2026-02-01", status: "new" },
    { name: "Spam", phone: "89990000000", email: "spam@x.ru", amount: 99, updated_at: "2026-01-01", status: "spam" },
    { name: "One", phone: common, email: "one@x.ru", amount: 1, updated_at: "2026-01-01", status: "new" },
    { name: "Two", phone: common, email: "two@x.ru", amount: 2, updated_at: "2026-01-01", status: "new" },
    { name: "Three", phone: common, email: "three@x.ru", amount: 3, updated_at: "2026-01-01", status: "new" }
  ];
  const erp = [{ full_name: "ERP", contacts: { phones: ["89997654321"], emails: [] }, balance: 300, changed: "2026-03-01" }];
  const result = mergeData(crm, erp);
  const merged = result.clients.find(client => client.name === "ERP");
  assert.equal(merged.amount, 600);
  assert.deepEqual(merged.sources, ["crm", "erp"]);
  assert.ok(result.clients.every(client => !client.phones.includes(common)));
  assert.ok(result.clients.every(client => client.amount >= 200));
  assert.equal(result.stats.records_dropped, 1);
  assert.equal(result.stats.duplicates_merged, 2);
  assert.equal(result.stats.unique_clients, 1);
});
