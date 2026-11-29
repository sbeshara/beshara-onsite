import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { CAPABILITIES, ROLE_COLUMNS, getMatrix } from "@/lib/permissions";
import { isAdminRole } from "@/lib/types";
import RoleMatrix from "./RoleMatrix";

export const metadata = { title: "Roles & Permissions · Beshara OnSite" };
export const dynamic = "force-dynamic";

const ROLES = [
  { name: "Principal Contractor", who: "You", text: "Everything, always. The only one who can change roles and permissions, remove Admins, and run the JobTread and Basecamp imports." },
  { name: "Admin", who: "Office", text: "Every job and every number. Invites people, assigns jobs, sends reports and invoices, and can View As anyone." },
  { name: "Senior PM", who: "A PM with the Senior PM title", text: "Every job and lead, budgets and proposals with prices, customers and the catalog, the team's daily check-in board, plus everything a PM does." },
  { name: "Preconstruction Manager", who: "A PM with the Preconstruction Manager title", text: "Builds bids: every job and lead, budgets, proposals with prices, customers and the catalog, plus everything a PM does." },
  { name: "PM (Construction Management)", who: "Field team", text: "Only their assigned jobs while in Preconstruction, Permitting or Construction: chats, files, plans & takeoff and daily logs. Proposals as scope only, never dollar amounts." },
  { name: "Client", who: "Your customers", text: "Only their own job: client chats, files shared with them, proposals to sign and their invoices. Never internal chats, budgets or team files." },
];

// The roles, what each one is, and a box per role for each permission.
export default async function RolesPage() {
  const me = await getMe();
  if (!isAdminRole(me.role)) redirect("/");
  const values = await getMatrix();
  return (
    <div className="page">
      <div className="page-h">
        <h1>Roles &amp; Permissions</h1>
        <p>What each role can do. {me.role === "owner" ? "Tick or untick a box to change it for everyone in that role; it applies right away. Locked boxes are fixed." : "Only the Principal Contractor can change these."}</p>
      </div>
      <section className="roles-cards">
        {ROLES.map((r) => (
          <div key={r.name} className="role-card">
            <b>{r.name}</b>
            <small>{r.who}</small>
            <p>{r.text}</p>
          </div>
        ))}
      </section>
      <RoleMatrix
        canEdit={me.role === "owner"}
        columns={ROLE_COLUMNS.map((c) => ({ key: c.key, label: c.label }))}
        rows={CAPABILITIES.map((c) => ({
          key: c.key, group: c.group, label: c.label, detail: c.detail,
          cells: Object.fromEntries(ROLE_COLUMNS.map((col) => {
            const cell = c.cells[col.key];
            return [col.key, cell ? { on: !!values[c.key]?.[col.key], locked: !!cell.locked, samePm: !!cell.samePm } : null];
          })),
        }))}
      />
      <p className="fine">Senior PMs and Preconstruction Managers are PMs with an extra title (set on Team &amp; Access), so they can always do what PMs can. Boxes marked &quot;same as PM&quot; follow the PM box.</p>
    </div>
  );
}
