export function normalizePhone(value) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("8")) digits = `7${digits.slice(1)}`;
  if (digits.length === 10) digits = `7${digits}`;
  return digits.length === 11 && digits.startsWith("7") ? `+${digits}` : null;
}

export function normalizeEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

class DisjointSet {
  constructor(size) {
    this.parent = Array.from({ length: size }, (_, index) => index);
    this.rank = Array(size).fill(0);
  }
  find(value) {
    if (this.parent[value] !== value) this.parent[value] = this.find(this.parent[value]);
    return this.parent[value];
  }
  union(a, b) {
    let rootA = this.find(a);
    let rootB = this.find(b);
    if (rootA === rootB) return;
    if (this.rank[rootA] < this.rank[rootB]) [rootA, rootB] = [rootB, rootA];
    this.parent[rootB] = rootA;
    if (this.rank[rootA] === this.rank[rootB]) this.rank[rootA] += 1;
  }
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function toRecord(item, source) {
  const phones = source === "crm"
    ? unique([normalizePhone(item.phone)])
    : unique((item.contacts?.phones ?? []).map(normalizePhone));
  const emails = source === "crm"
    ? unique([normalizeEmail(item.email)])
    : unique((item.contacts?.emails ?? []).map(normalizeEmail));
  return {
    name: String(source === "crm" ? item.name ?? "" : item.full_name ?? "").trim(),
    phones,
    emails,
    amount: Number(source === "crm" ? item.amount ?? 0 : item.balance ?? 0),
    changedAt: Date.parse(source === "crm" ? item.updated_at : item.changed) || 0,
    source,
    spam: source === "crm" && String(item.status ?? "").toLowerCase() === "spam"
  };
}

function contactMap(records, ignored = new Set()) {
  const map = new Map();
  records.forEach((record, index) => {
    for (const contact of [...record.phones, ...record.emails]) {
      if (ignored.has(contact)) continue;
      if (!map.has(contact)) map.set(contact, []);
      map.get(contact).push(index);
    }
  });
  return map;
}

function unionByContacts(records, ignored = new Set()) {
  const dsu = new DisjointSet(records.length);
  for (const indexes of contactMap(records, ignored).values()) {
    for (let i = 1; i < indexes.length; i += 1) dsu.union(indexes[0], indexes[i]);
  }
  return dsu;
}

// A contact is shared only when it reaches at least three otherwise distinct
// people. The preliminary graph deliberately excludes all 3+-occurrence
// candidates, so three duplicate rows for one person do not become "shared".
function findSharedContacts(records) {
  const allContacts = contactMap(records);
  const candidates = new Set(
    [...allContacts].filter(([, indexes]) => new Set(indexes).size >= 3).map(([contact]) => contact)
  );
  if (!candidates.size) return candidates;
  const personalGraph = unionByContacts(records, candidates);
  const shared = new Set();
  for (const contact of candidates) {
    const distinctPeople = new Set(allContacts.get(contact).map(index => personalGraph.find(index)));
    if (distinctPeople.size >= 3) shared.add(contact);
  }
  return shared;
}

export function mergeData(crmItems, erpItems, options = {}) {
  const fetched = crmItems.length + erpItems.length;
  const normalized = [
    ...crmItems.map(item => toRecord(item, "crm")),
    ...erpItems.map(item => toRecord(item, "erp"))
  ];
  const records = normalized.filter(record => !record.spam && (record.phones.length || record.emails.length));
  const recordsDropped = fetched - records.length;
  const sharedContacts = findSharedContacts(records);
  options.onSharedContacts?.([...sharedContacts].sort());

  for (const record of records) {
    record.phones = record.phones.filter(value => !sharedContacts.has(value));
    record.emails = record.emails.filter(value => !sharedContacts.has(value));
  }

  // Rows left with no personal contact after removing shared contacts cannot
  // be linked, but remain separate valid clients (they were valid on input).
  const graph = unionByContacts(records);
  const groups = new Map();
  records.forEach((record, index) => {
    const root = graph.find(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(record);
  });

  const mergedClients = [...groups.values()].map(group => {
    const newest = [...group].sort((a, b) => b.changedAt - a.changedAt)[0];
    return {
      name: newest.name,
      phones: unique(group.flatMap(record => record.phones)).sort(),
      emails: unique(group.flatMap(record => record.emails)).sort(),
      amount: group.reduce((sum, record) => sum + record.amount, 0),
      sources: unique(group.map(record => record.source)).sort()
    };
  });
  const clients = mergedClients
    .filter(client => client.amount >= 200)
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));

  return {
    clients,
    stats: {
      crm_fetched: crmItems.length,
      erp_fetched: erpItems.length,
      records_dropped: recordsDropped,
      duplicates_merged: records.length - groups.size,
      unique_clients: clients.length
    }
  };
}
