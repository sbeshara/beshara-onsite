import Link from "next/link";
import ProjectSwitcher from "@/components/ProjectSwitcher";
import Rail from "@/components/Rail";
import InstallNudge from "@/components/InstallNudge";
import ServiceWorker from "@/components/ServiceWorker";
import { getMe } from "@/lib/auth";
import { getAccess } from "@/lib/access";
import { LEAD_FILTER } from "@/lib/jobs";
import { ROLE_LABEL } from "@/lib/constants";
import { getPreview } from "@/lib/preview";
import { getViewAs } from "@/lib/viewas";
import { allowed, can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { myUnread } from "@/lib/unread";
import { isAdminRole } from "@/lib/types";
import ViewAsPicker from "@/components/ViewAsPicker";
import { viewAsPeople } from "@/lib/viewas-people";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  const preview = await getPreview();
  const viewAs = preview ? null : await getViewAs();
  const supabase = await createClient();
  // Leads live in the office tools, not in the project list.
  // Clients see whatever they've been invited to (a lead too, to sign its proposal).
  const base = supabase.from("projects").select("id, name, town, phase, status, primary_client_id");
  const { data } = await (me.role === "client" ? base : base.not("status", "in", LEAD_FILTER)).order("created_at");
  const all = data ?? [];
  const unreadRows = preview || viewAs ? [] : await myUnread();
  const unreadProjects = [...new Set(((unreadRows ?? []) as { project_id: string }[]).map((r) => r.project_id))];

  // While previewing as a client, the menus show exactly what that client would see.
  const previewProject = preview ? all.find((p) => p.id === preview) : undefined;
  let previewClient = "the client";
  if (previewProject?.primary_client_id) {
    const { data: c } = await supabase.from("profiles").select("full_name, email").eq("id", previewProject.primary_client_id).maybeSingle();
    if (c) previewClient = c.full_name || c.email;
  }
  // While viewing as someone, the menus show exactly their projects and tools.
  const projects = previewProject ? [previewProject] : viewAs?.projectIds ? all.filter((p) => viewAs.projectIds!.includes(p.id)) : all;
  const isClient = me.role === "client" || !!previewProject || !!viewAs?.isClient;
  const isAdmin = isAdminRole(me.role) && !previewProject && (!viewAs || isAdminRole(viewAs.profile.role));
  const viewAsPicker = isAdminRole(me.role) && !previewProject ? await viewAsPeople(me.id) : null;
  // Viewing as a client (started from a project's people page): show them too.
  if (viewAsPicker && viewAs && !viewAsPicker.some((p) => p.id === viewAs.profile.id))
    viewAsPicker.push({ id: viewAs.profile.id, name: viewAs.profile.full_name || viewAs.profile.email, role: "Client" });
  const canCreate = !previewProject && !viewAs && (await allowed(me.role, "pm_create_projects"));
  // A client's menu shows Proposals once something has been sent to them.
  const { data: sent } = isClient && projects[0] ? await supabase.rpc("client_proposals", { p_project: projects[0].id }) : { data: [] };

  return (
    <div className="app">
      <ServiceWorker />
      <header className="top">
        <Link href="/" className="logo" aria-label="Beshara Builders, go to dashboard" />
        <span className="hub">OnSite</span>
        {viewAsPicker && <ViewAsPicker people={viewAsPicker} current={viewAs?.profile.id ?? null} site="" />}
        <Link href="/account" className="userchip" title="Your account">
          <b>{me.full_name || me.email}</b>
          <small>{ROLE_LABEL[me.role]}</small>
        </Link>
        <form id="signout-form" action="/auth/signout" method="post">
          <button className="signout" type="submit">Sign Out</button>
        </form>
        <ProjectSwitcher projects={projects} isClient={isClient} isAdmin={isAdmin} canCreate={canCreate} />
        {previewProject && (
          <div className="previewbar" role="status">
            <span>
              Viewing <b>{previewProject.name}</b> as <b>{previewClient}</b> sees it. You can look around, but you can&apos;t post or change anything here.
            </span>
            <a className="linkbtn" href="/preview/exit">Exit Client View</a>
          </div>
        )}
        {viewAs && (
          <div className="previewbar" role="status">
            <span>
              Viewing as <b>{viewAs.profile.full_name || viewAs.profile.email}</b> ({ROLE_LABEL[viewAs.profile.role]}): what they see, read-only. You
              can&apos;t post or change anything as them.
            </span>
            <a className="linkbtn" href="/view-as/exit">Exit View As</a>
          </div>
        )}
      </header>
      {me.role === "client" && !previewProject && !viewAs && <InstallNudge />}
      <div className="shell">
        <Rail
          projects={projects}
          isClient={isClient}
          isAdmin={isAdmin}
          isOwner={me.role === "owner" && !previewProject && !viewAs}
          canCreate={canCreate}
          office={!isClient && !previewProject && !viewAs && (await getAccess()).seesNumbers}
          invoicing={!isClient && !previewProject && !viewAs && (await getAccess()).invoicing}
          clientInvoices={!isClient || (await can({ role: "client" }, "client_invoices"))}
          unread={unreadProjects}
          proposals={Array.isArray(sent) ? sent.length : 0}
        />
        <main className="panel work">{children}</main>
      </div>
    </div>
  );
}
