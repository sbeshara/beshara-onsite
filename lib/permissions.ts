import "server-only";
import { cache } from "react";
import { createAdminClient } from "./supabase/admin";
import type { Role } from "./types";

// Role permissions the Principal Contractor can switch on and off (Team &
// Access → Permissions). Everything else about each role is fixed.
export const PERMISSIONS = [
  {
    key: "pm_send_reports",
    role: "construction",
    label: "Send progress reports",
    detail: "Construction Management can send approved reports for their own jobs to the client, not just approve them.",
    default: false,
  },
  {
    key: "pm_create_projects",
    role: "construction",
    label: "Create projects",
    detail: "Construction Management can create new OnSite projects and import JobTread jobs. They're added to the projects they create.",
    default: false,
  },
  {
    key: "clients_start_chats",
    role: "client",
    label: "Start new chats",
    detail: "Clients can start new chats on their project. Off means only your team creates chats; clients still reply in them.",
    default: true,
  },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const getPermissions = cache(async (): Promise<Record<PermissionKey, boolean>> => {
  const { data } = await createAdminClient().from("app_settings").select("key, value").like("key", "perm:%");
  const saved = new Map((data ?? []).map((r) => [String(r.key).slice(5), r.value === "true"]));
  return Object.fromEntries(PERMISSIONS.map((p) => [p.key, saved.get(p.key) ?? p.default])) as Record<PermissionKey, boolean>;
});

// Whether this role may do this. Admins and the Principal Contractor always can.
export async function allowed(role: Role, key: PermissionKey) {
  if (role === "owner" || role === "admin") return true;
  const perm = PERMISSIONS.find((p) => p.key === key)!;
  return perm.role === role && (await getPermissions())[key];
}

// ---------------------------------------------------------------------------
// Roles & Permissions: one table of what each role can do, with a checkbox per
// role (Office → Roles & Permissions). The Principal Contractor can do
// everything and changes the boxes; locked boxes are fixed.
//
// Columns: Admin, Senior PM, Preconstruction Manager, PM (Construction
// Management), Client. Senior PMs and Preconstruction Managers are PMs with an
// extra title, so they can also do whatever PMs can.
//
// Each box is stored as app_settings perm:<key>:<column>, except three older
// ones that keep their names (see `legacy`). The database reads the same
// settings (public.may()) for what it enforces: numbers, client activity and
// client invoices.
// ---------------------------------------------------------------------------

export const ROLE_COLUMNS = [
  { key: "admin", label: "Admin" },
  { key: "senior", label: "Senior PM" },
  { key: "precon", label: "Preconstruction Manager" },
  { key: "pm", label: "PM" },
  { key: "client", label: "Client" },
] as const;
export type RoleColumn = (typeof ROLE_COLUMNS)[number]["key"];

// on: the default (or the fixed value when locked). Missing: doesn't apply.
type Cell = { on: boolean; locked?: boolean; legacy?: string; samePm?: boolean };
export type Capability = { key: string; group: string; label: string; detail: string; cells: Partial<Record<RoleColumn, Cell>> };

const L = (on: boolean): Cell => ({ on, locked: true });
export const CAPABILITIES: Capability[] = [
  // Jobs
  { key: "jobs_all", group: "Jobs", label: "Every job", detail: "See every job, not just the ones they're assigned to.", cells: { admin: L(true), senior: L(true), precon: L(true), pm: L(false) } },
  { key: "jobs_assigned", group: "Jobs", label: "Their assigned jobs", detail: "Chats (including Internal Only), files, plans & takeoff while a job is in Preconstruction, Permitting or Construction.", cells: { admin: L(true), senior: L(true), precon: L(true), pm: L(true) } },
  { key: "daily_logs", group: "Jobs", label: "Daily logs", detail: "Write and read daily logs with photos. Clients never see them.", cells: { admin: L(true), senior: L(true), precon: L(true), pm: L(true) } },
  { key: "create_projects", group: "Jobs", label: "Create projects", detail: "Create new jobs and import JobTread jobs. They're added to the jobs they create.", cells: { admin: L(true), senior: { on: false, samePm: true }, precon: { on: false, samePm: true }, pm: { on: false, legacy: "pm_create_projects" } } },
  { key: "send_reports", group: "Jobs", label: "Send progress reports", detail: "Send approved progress reports to the client, not just approve them.", cells: { admin: L(true), senior: { on: false, samePm: true }, precon: { on: false, samePm: true }, pm: { on: false, legacy: "pm_send_reports" } } },
  // Office
  { key: "numbers", group: "Office", label: "Prices, costs & budgets", detail: "Budgets, documents with prices and margins, leads, customers and the catalog. Without it, proposals show as scope only.", cells: { admin: L(true), senior: { on: true }, precon: { on: true }, pm: L(false) } },
  { key: "invoicing", group: "Office", label: "Invoicing", detail: "See and send invoices and payments, and connect QuickBooks. Needs Prices, costs & budgets.", cells: { admin: { on: true }, senior: { on: false }, precon: { on: false }, pm: L(false) } },
  { key: "client_activity", group: "Office", label: "When clients open proposals", detail: "The Client activity box on documents (sent, first opened, every view) and 'opened' in Recent Activity. Needs Prices, costs & budgets.", cells: { admin: { on: true }, senior: { on: false }, precon: { on: false }, pm: L(false) } },
  // Admin
  { key: "team", group: "Admin", label: "Team & Access, message all clients", detail: "Invite people, assign jobs, View As, and message every client at once.", cells: { admin: L(true), senior: L(false), precon: L(false), pm: L(false) } },
  { key: "imports", group: "Admin", label: "JobTread and Basecamp imports", detail: "Only the Principal Contractor.", cells: { admin: L(false), senior: L(false), precon: L(false), pm: L(false) } },
  { key: "roles", group: "Admin", label: "Change roles & permissions", detail: "Only the Principal Contractor. Admins can see this page.", cells: { admin: L(false), senior: L(false), precon: L(false), pm: L(false) } },
  // Clients
  { key: "client_proposals", group: "Clients", label: "Review and sign proposals", detail: "Proposals, change orders and additional scope you send them, with e-signature.", cells: { client: L(true) } },
  { key: "client_invoices", group: "Clients", label: "See their invoices", detail: "The Invoices page and the invoices box on their Home: billed, paid, balance and each payment.", cells: { client: { on: true } } },
  { key: "start_chats", group: "Clients", label: "Start new chats", detail: "Off means only your team creates chats; clients still reply in them.", cells: { client: { on: true, legacy: "clients_start_chats" } } },
];

const settingKey = (cap: Capability, col: RoleColumn) => {
  const c = cap.cells[col];
  return c?.legacy ? `perm:${c.legacy}` : `perm:${cap.key}:${col}`;
};

export const getMatrix = cache(async (): Promise<Record<string, Partial<Record<RoleColumn, boolean>>>> => {
  const { data } = await createAdminClient().from("app_settings").select("key, value").like("key", "perm:%");
  const saved = new Map((data ?? []).map((r) => [String(r.key), r.value === "true"]));
  const out: Record<string, Partial<Record<RoleColumn, boolean>>> = {};
  for (const cap of CAPABILITIES) {
    out[cap.key] = {};
    for (const col of ROLE_COLUMNS.map((c) => c.key)) {
      const cell = cap.cells[col];
      if (!cell) continue;
      out[cap.key][col] = cell.locked ? cell.on : saved.get(settingKey(cap, col)) ?? cell.on;
    }
    // Senior PMs and Preconstruction Managers can always do what PMs can.
    for (const col of ["senior", "precon"] as const) if (cap.cells[col]?.samePm) out[cap.key][col] = out[cap.key].pm;
  }
  return out;
});

// Whether this person may do this. The Principal Contractor always can.
export async function can(who: { role: Role; senior?: boolean; precon?: boolean }, key: string) {
  if (who.role === "owner") return true;
  const m = (await getMatrix())[key];
  if (!m) return false;
  if (who.role === "admin") return !!m.admin;
  if (who.role === "client") return !!m.client;
  return !!m.pm || (!!who.senior && !!m.senior) || (!!who.precon && !!m.precon);
}

// Saves one box; returns an error message, or null.
export async function saveCell(key: string, col: RoleColumn, on: boolean): Promise<string | null> {
  const cap = CAPABILITIES.find((c) => c.key === key);
  const cell = cap?.cells[col];
  if (!cap || !cell) return "Unknown permission.";
  if (cell.locked || cell.samePm) return "That one can't be changed here.";
  const { error } = await createAdminClient().from("app_settings").upsert({ key: settingKey(cap, col), value: on ? "true" : "false" });
  return error ? "Couldn't save that. Try again." : null;
}
