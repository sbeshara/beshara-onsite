import Link from "next/link";
import { redirect } from "next/navigation";
import PeopleManager from "@/app/(app)/projects/[id]/people/PeopleManager";
import { getMe } from "@/lib/auth";
import { PHASES } from "@/lib/constants";
import { plural } from "@/lib/format";
import { loadProjectPeople } from "@/lib/project-people";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isAdminRole, type Profile } from "@/lib/types";
import { getPermissions, PERMISSIONS } from "@/lib/permissions";
import { dailyLogOwners } from "@/lib/checklist";
import DailyLogPicker from "./DailyLogPicker";
import { preconIds, seniorPmIds } from "@/lib/senior";
import PermissionsPanel from "./PermissionsPanel";
import TeamManager from "./TeamManager";

export const metadata = { title: "Team & Access · Beshara OnSite" };

// Jobs in construction first, as in the side menu.
const GROUP_ORDER = [2, 1, 0, 4];

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ view?: string; job?: string }> }) {
  const me = await getMe();
  if (!isAdminRole(me.role)) redirect("/");
  const { view, job } = await searchParams;
  const byJob = view === "jobs";
  const perms = view === "permissions";
  const supabase = await createClient();
  const [{ data: people }, { data: members }, { data: projects }, { data: users }] = await Promise.all([
    supabase.from("profiles").select("*").neq("role", "client").order("full_name"),
    supabase.from("project_members").select("user_id, project_id, profiles(role)"),
    supabase.from("projects").select("id, name, town, phase").order("name"),
    createAdminClient().auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const assigned: Record<string, string[]> = {};
  for (const m of members ?? []) (assigned[m.user_id] ??= []).push(m.project_id);
  // When each person last signed in; null means they haven't accepted their invite yet.
  const lastSignIn: Record<string, string | null> = {};
  for (const u of users?.users ?? []) lastSignIn[u.id] = u.last_sign_in_at ?? null;
  const team = ((people ?? []) as Profile[]).sort((a, b) => Number(!lastSignIn[a.id]) - Number(!lastSignIn[b.id]));

  const tabs = (
    <nav className="tabs team-tabs" aria-label="View">
      <Link className="tab" href="/team" aria-current={!byJob && !perms ? "page" : undefined}>
        By Person
      </Link>
      <Link className="tab" href="/team?view=jobs" aria-current={byJob ? "page" : undefined}>
        By Job
      </Link>
      <Link className="tab" href="/roles">
        Roles &amp; Permissions
      </Link>
    </nav>
  );

  if (perms) redirect("/roles"); // moved to Roles & Permissions
  if (perms) {
    const now = await getPermissions();
    const ROLE_NAME = { construction: "Construction Management", client: "Clients" } as const;
    return (
      <div className="page">
        <div className="page-h">
          <h1>Team &amp; Access</h1>
          <p>Switch these on or off for everyone in that role. Changes apply right away.</p>
        </div>
        {tabs}
        <PermissionsPanel
          canEdit={me.role === "owner"}
          perms={PERMISSIONS.map((p) => ({ key: p.key, role: ROLE_NAME[p.role], label: p.label, detail: p.detail, on: now[p.key] }))}
        />
        <section className="perm-fixed">
          <div className="sec-h"><h2>What Each Role Can Always Do</h2></div>
          <div className="box rowlist">
            <div className="rowitem perm-row"><span className="perm-role">Principal Contractor</span><span>Everything, including roles, permissions and removing Admins.</span><span /></div>
            <div className="rowitem perm-row"><span className="perm-role">Admin</span><span>Every job: create projects, invite clients and the team, link JobTread jobs, approve and send reports, Basecamp import, View As.</span><span /></div>
            <div className="rowitem perm-row"><span className="perm-role">Senior PM · Preconstruction Manager</span><span>Every job and lead, all proposal numbers (prices, costs and margins), customers and the catalog, plus everything Construction Management can do.</span><span /></div>
            <div className="rowitem perm-row"><span className="perm-role">Construction Management (PM)</span><span>Only their assigned jobs while they&apos;re in Preconstruction, Permitting or Construction: chats (including Internal Only), files, Daily Check-In, and their jobs&apos; progress reports. They see proposals as scope only, never dollar amounts, and can move a job between Preconstruction, Permitting and Construction.</span><span /></div>
            <div className="rowitem perm-row"><span className="perm-role">Clients</span><span>Only their project: client chats and files shared with them. Never internal chats or team-only files.</span><span /></div>
          </div>
        </section>
      </div>
    );
  }

  if (!byJob) {
    return (
      <div className="page">
        <div className="page-h">
          <h1>Team &amp; Access</h1>
          <p>
            The Principal Contractor and Admins see every job. Construction Management only sees the jobs ticked under their name. Changes save as
            you tick.
          </p>
        </div>
        {tabs}
        <TeamManager me={{ id: me.id, role: me.role }} people={team} projects={projects ?? []} assigned={assigned} lastSignIn={lastSignIn} senior={await seniorPmIds()} precon={await preconIds()} />
      </div>
    );
  }

  // By Job: everyone on each job, and the selected job's Team & Clients.
  type Row = { user_id: string; project_id: string; profiles: { role: string } | null };
  const counts: Record<string, { team: number; clients: number; pending: number }> = {};
  for (const m of (members ?? []) as unknown as Row[]) {
    const c = (counts[m.project_id] ??= { team: 0, clients: 0, pending: 0 });
    if (m.profiles?.role === "client") {
      c.clients++;
      if (!lastSignIn[m.user_id]) c.pending++;
    } else if (m.profiles?.role === "construction") c.team++;
  }
  const list = projects ?? [];
  const selectedId = list.some((p) => p.id === job) ? job! : (list.find((p) => p.phase === 2) ?? list[0])?.id;
  const [selected, owners] = await Promise.all([selectedId ? loadProjectPeople(selectedId) : null, dailyLogOwners(createAdminClient()).catch(() => ({}) as Awaited<ReturnType<typeof dailyLogOwners>>)]);
  const owner = selectedId ? owners[selectedId] : undefined;

  return (
    <div className="page">
      <div className="page-h">
        <h1>Team &amp; Access</h1>
        <p>Pick a job to see everyone on it, your team and the client&apos;s contacts, and add people right there.</p>
      </div>
      {tabs}
      <div className="byjob">
        <nav className="box byjob-list" aria-label="Jobs">
          {GROUP_ORDER.map((ph) => {
            const group = list.filter((p) => p.phase === ph);
            if (!group.length) return null;
            return (
              <div key={ph} className={`pgroup ph${ph}`}>
                <div className="byjob-h">
                  <span>{PHASES[ph]}</span>
                  <span className="pg-count">{group.length}</span>
                </div>
                {group.map((p) => {
                  const c = counts[p.id] ?? { team: 0, clients: 0, pending: 0 };
                  return (
                    <Link key={p.id} className="proj" href={`/team?view=jobs&job=${p.id}`} aria-current={p.id === selectedId ? "page" : undefined}>
                      <span className={`pdot ph${p.phase}`} aria-hidden="true" />
                      <span className="n">{p.name}</span>
                      <span />
                      <span className="m">
                        {plural(c.team, "PM")} · {plural(c.clients, "client")}
                        {!c.team && <b className="byjob-warn"> · no PM</b>}
                        {!c.clients ? <b className="byjob-warn"> · no client</b> : c.pending ? <b className="byjob-warn"> · {c.pending} invite pending</b> : null}
                      </span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
          {!list.length && <p className="fine" style={{ padding: 16 }}>No projects yet.</p>}
        </nav>
        <div className="byjob-detail">
          {selected ? (
            <>
              <div className="byjob-title">
                <h2>{selected.name}</h2>
                <Link className="linkbtn" href={`/projects/${selected.projectId}`}>
                  Open Project →
                </Link>
              </div>
              {owner && (
                <DailyLogPicker
                  key={selected.projectId}
                  projectId={selected.projectId}
                  owner={owner.userId}
                  how={owner.how}
                  members={owner.members.map((m) => ({ id: m.id, name: m.full_name || m.email }))}
                />
              )}
              <PeopleManager
                key={selected.projectId}
                projectId={selected.projectId}
                primaryClientId={selected.primaryClientId}
                staff={selected.staff}
                assigned={selected.assigned}
                clients={selected.clients}
                status={selected.status}
              />
            </>
          ) : (
            <p className="fine">Pick a job on the left.</p>
          )}
        </div>
      </div>
    </div>
  );
}
