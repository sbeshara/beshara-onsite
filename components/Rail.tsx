"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookIcon, ChatIcon, DocIcon, GridIcon, HardHatIcon, PeopleIcon, UploadIcon } from "./Icons";

type P = { id: string; name: string; town: string; phase: number; status?: string | null };

// The team's jobs, in sections by status like JobTread: what's being built
// first, finished jobs folded away at the bottom.
const SECTIONS = ["Construction", "Permitting", "Preconstruction", "Approved", "Complete"] as const;

// The side menu.
// Team: Dashboard, the office tools (for the people who see numbers), the
// jobs in status sections, then Manage.
// Clients: no project list (they have one job), just their own things.
export default function Rail({
  projects,
  isClient,
  isAdmin,
  isOwner = false,
  canCreate = isAdmin,
  office = false,
  invoicing = false,
  clientInvoices = true,
  unread,
  proposals = 0,
}: {
  projects: P[];
  isClient: boolean;
  isAdmin: boolean; // Owner or Admin
  isOwner?: boolean;
  canCreate?: boolean;
  office?: boolean; // Owner, Admin, Senior PM, Preconstruction Manager
  invoicing?: boolean; // Roles & Permissions → Invoicing
  clientInvoices?: boolean; // Roles & Permissions → clients see their invoices
  unread: string[];
  proposals?: number; // documents sent to the client
}) {
  const path = usePathname();
  const on = (href: string, exact = false) => (exact ? path === href : path === href || path.startsWith(`${href}/`));
  const nav = (href: string, icon: React.ReactNode, label: React.ReactNode, current = on(href)) => (
    <Link key={href} className="navi" href={href} aria-current={current ? "page" : undefined}>
      {icon} {label}
    </Link>
  );

  if (isClient) {
    // The client's job: with more than one, they pick it at the top.
    const current = projects.find((p) => path.startsWith(`/projects/${p.id}`)) ?? projects[0];
    const base = current ? `/projects/${current.id}` : "";
    const newMsgs = current && unread.includes(current.id);
    return (
      <nav className="panel rail" aria-label="Main">
        <div className="rail-sec">
          {projects.length > 1 && (
            <div className="rail-pick">
              {projects.map((p) => (
                <Link key={p.id} className={`chip ${p.id === current?.id ? "on" : ""}`} href={`/projects/${p.id}`} aria-pressed={p.id === current?.id}>{p.name}</Link>
              ))}
            </div>
          )}
          {nav("/", <GridIcon />, "Home", path === "/")}
          {current && (
            <>
              {nav(base, <ChatIcon />, <>Messages{newMsgs && <span className="newb" aria-label="New messages">New</span>}</>, path === base || path.startsWith(`${base}/chats`))}
              {nav(`${base}/files`, <DocIcon />, "Files")}
              {proposals > 0 && nav(`${base}/proposals`, <BookIcon />, "Proposals")}
              {clientInvoices && nav(`${base}/invoices`, <DocIcon />, "Invoices")}
              {nav(`${base}/punch`, <DocIcon />, "Punch List")}
            </>
          )}
          {nav("/account", <PeopleIcon />, "Your Account")}
        </div>
      </nav>
    );
  }

  const link = (p: P) => {
    const current = path.startsWith(`/projects/${p.id}`);
    return (
      <Link key={p.id} className="proj" href={`/projects/${p.id}`} aria-current={current ? "page" : undefined}>
        <span className={`pdot ph${p.phase}`} aria-hidden="true" />
        <span className="n">{p.name}</span>
        {unread.includes(p.id) && !current ? <span className="newb" aria-label="New messages">New</span> : <span />}
        {p.town && <span className="m">{p.town}</span>}
      </Link>
    );
  };
  const sectionOf = (p: P) => (SECTIONS as readonly string[]).includes(p.status ?? "") ? p.status! : p.phase === 4 ? "Complete" : p.phase === 2 ? "Construction" : p.phase === 1 ? "Permitting" : "Preconstruction";

  return (
    <nav className="panel rail" aria-label="Main">
      <div className="rail-sec">
        {nav("/", <GridIcon />, "Dashboard", path === "/")}
        {nav("/messages", <ChatIcon />, <>Messages{unread.length > 0 && <span className="newb" aria-label="New messages">New</span>}</>)}
      </div>

      {office && (
        <div className="rail-sec rail-office">
          <h2>Office</h2>
          {nav("/office", <HardHatIcon />, "Jobs", path === "/office" || path.startsWith("/office/jobs"))}
          {nav("/office/customers", <PeopleIcon />, "Customers")}
          {nav("/office/documents", <BookIcon />, "Documents")}
          {nav("/office/catalog", <BookIcon />, "Catalog")}
          {invoicing && nav("/office/invoicing", <DocIcon />, "Invoicing")}
        </div>
      )}

      <div className="rail-sec rail-projects">
        <div className="rail-h">
          <h2>{isAdmin || office ? "Jobs" : "Your Jobs"}</h2>
          <span className="rail-count">{projects.length}</span>
        </div>
        <div className="rail-scroll">
          {SECTIONS.map((s) => {
            const list = projects.filter((p) => sectionOf(p) === s);
            if (!list.length) return null;
            const here = list.some((p) => path.startsWith(`/projects/${p.id}`));
            return (
              <details key={s} className={`pgroup st-${s.toLowerCase()}`} open={s !== "Complete" || here}>
                <summary>
                  <span>{s}</span>
                  <span className="pg-count">{list.length}</span>
                </summary>
                {list.map(link)}
              </details>
            );
          })}
          {projects.length === 0 && <p className="upl" style={{ padding: "4px 16px" }}>No jobs yet.</p>}
          {canCreate && (
            <Link className="navi newp" href="/projects/new" aria-current={path === "/projects/new" ? "page" : undefined}>
              + New Project
            </Link>
          )}
        </div>
      </div>

      <div className="rail-sec rail-tools">
        <h2>Manage</h2>
        <a className="navi" href={process.env.NEXT_PUBLIC_REPORTS_URL ?? "https://reports.besharabuilders.com"} target="_blank" rel="noreferrer">
          <DocIcon /> Progress Reports <span className="navi-ext">↗</span>
        </a>
        {isAdmin && nav("/team", <PeopleIcon />, "Team & Access", on("/team", true))}
        {isAdmin && nav("/broadcast", <ChatIcon />, "Message All Clients", on("/broadcast", true))}
        {isAdmin && nav("/roles", <PeopleIcon />, "Roles & Permissions", on("/roles", true))}
        {isOwner && nav("/office/import", <UploadIcon />, "JobTread Import")}
        {isOwner && nav("/basecamp", <UploadIcon />, "Basecamp Import", on("/basecamp", true))}
      </div>
    </nav>
  );
}
