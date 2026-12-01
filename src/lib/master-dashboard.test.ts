import assert from "node:assert/strict";
import { masterDashboardFrom, normalizeUf, previousBounds, resolveDashboardPeriod, ufByOrganizationId, type DashboardClient } from "./master-dashboard";

assert.equal(normalizeUf("sp"), "SP");
const byCnpj = ufByOrganizationId(
  [
    { id: "cliente", document: "67.141.813/0001-72" },
    { id: "agencia", document: "00.000.000/0001-00" },
  ],
  [
    { cnpj: "67141813000172", state: "rs" },
    { cnpj: "67141813000172", state: "SP" },
  ],
);
assert.equal(byCnpj.get("cliente"), "RS");
assert.equal(byCnpj.has("agencia"), false);
assert.equal(normalizeUf("São Paulo"), null);
assert.deepEqual(previousBounds({ start: "2026-10-01", end: "2026-10-31" }), {
  start: "2026-09-01",
  end: "2026-09-30",
});

const period = resolveDashboardPeriod({ mode: "custom", since: "2026-10-01", until: "2026-10-31" }, "2026-10-30");
assert.equal(period.mode, "custom");

const clients: DashboardClient[] = [
  {
    id: "1",
    legalName: "Almeida Cred",
    commercialName: "Almeida Cred",
    status: "active",
    createdAt: "2026-10-05T12:00:00.000Z",
    startsOn: "2026-01-01",
    endsOn: "2026-12-31",
    state: "SP",
    invoices: [
      { competence: "2026-10-01", dueDate: "2026-10-10", totalCents: 500000, status: "paid", paidAt: "2026-10-09T12:00:00.000Z" },
      { competence: "2026-11-01", dueDate: "2026-11-10", totalCents: 500000, status: "pending", paidAt: null },
    ],
  },
  {
    id: "2",
    legalName: "Sul Financeira",
    status: "overdue",
    createdAt: "2026-09-01T12:00:00.000Z",
    startsOn: "2026-09-01",
    endsOn: null,
    state: "RS",
    invoices: [
      { competence: "2026-10-01", dueDate: "2026-10-05", totalCents: 200000, status: "overdue", paidAt: null },
    ],
  },
  {
    id: "3",
    legalName: "Inativa Norte",
    status: "disabled",
    createdAt: "2025-01-01T12:00:00.000Z",
    startsOn: "2025-01-01",
    endsOn: "2025-12-31",
    state: "AM",
    invoices: [],
  },
];

const snap = masterDashboardFrom(clients, { mode: "custom", since: "2026-10-01", until: "2026-10-31" }, "2026-10-15");
assert.equal(snap.activeClients.value, 2);
assert.equal(snap.newClients.value, 1);
assert.equal(snap.periodRevenue.cents, 700000);
assert.equal(snap.overdueClients.value, 1);
assert.equal(snap.paymentSlices.find((item) => item.key === "paid")?.cents, 500000);
assert.equal(snap.paymentSlices.find((item) => item.key === "overdue")?.cents, 200000);
assert.equal(snap.topClients[0]?.name, "Almeida Cred");
assert.equal(snap.regions.find((item) => item.key === "SE")?.clients, 1);
assert.equal(snap.regions.find((item) => item.key === "S")?.clients, 1);
assert.deepEqual(
  snap.ufs.map((item) => item.uf).sort(),
  ["RS", "SP"],
);
assert.ok(snap.revenueClientsSeries.length === 6);
assert.ok(snap.dueWeeks.length === 4);
assert.equal(snap.statusSlices.find((item) => item.key === "inactive")?.value, 1);
assert.equal(snap.kpiClients.activeClients.length, 2);
assert.equal(snap.kpiClients.newClients.length, 1);
assert.equal(snap.kpiClients.periodRevenue.length, 2);
assert.equal(snap.kpiClients.overdueClients.length, 1);
const october = snap.revenueClientsSeries.find((item) => item.key === "2026-10");
assert.equal(october?.activeClients, 1);

const withMms = masterDashboardFrom(
  [
    ...clients,
    {
      id: "mms",
      legalName: "MMS MARKETING E SISTEMAS DIGITAIS LTDA",
      commercialName: "MMS",
      status: "active",
      createdAt: "2026-10-12T12:00:00.000Z",
      startsOn: "2026-01-01",
      endsOn: null,
      state: "MG",
      invoices: [],
    },
  ],
  { mode: "custom", since: "2026-10-01", until: "2026-10-31" },
  "2026-10-15",
);
assert.equal(withMms.activeClients.value, 2);
assert.equal(withMms.newClients.value, 1);
assert.equal(withMms.kpiClients.activeClients.some((item) => /MMS/i.test(item.name)), false);
assert.equal(withMms.kpiClients.newClients.some((item) => /MMS/i.test(item.name)), false);
assert.equal(withMms.kpiClients.periodRevenue.some((item) => /MMS/i.test(item.name)), false);
assert.equal(withMms.kpiClients.overdueClients.some((item) => /MMS/i.test(item.name)), false);
assert.equal(withMms.kpiClients.dueThisWeek.some((item) => /MMS/i.test(item.name)), false);
assert.equal(withMms.kpiClients.dueNextWeek.some((item) => /MMS/i.test(item.name)), false);
assert.equal(withMms.topClients.some((item) => /MMS/i.test(item.name)), false);
assert.equal(withMms.regions.find((item) => item.key === "SE")?.clients, 1);
assert.equal(withMms.statusSlices.reduce((sum, item) => sum + item.value, 0), 3);

const withWalkup = masterDashboardFrom(
  [
    ...clients,
    {
      id: "walkup",
      legalName: "WALKUP TECNOLOGIA E SISTEMAS LTDA",
      commercialName: "Walkup",
      status: "active",
      createdAt: "2026-10-08T12:00:00.000Z",
      startsOn: "2026-01-01",
      endsOn: null,
      state: "RS",
      invoices: [
        { competence: "2026-10-01", dueDate: "2026-10-20", totalCents: 99800, status: "paid", paidAt: "2026-10-19T12:00:00.000Z" },
      ],
    },
  ],
  { mode: "custom", since: "2026-10-01", until: "2026-10-31" },
  "2026-10-15",
);
assert.equal(withWalkup.activeClients.value, 2);
assert.equal(withWalkup.newClients.value, 1);
assert.equal(withWalkup.periodRevenue.cents, 700000);
assert.equal(withWalkup.topClients.some((item) => /WALKUP/i.test(item.name)), false);
assert.equal(withWalkup.kpiClients.periodRevenue.some((item) => /WALKUP/i.test(item.name)), false);
