"use client";

import { usePathname, useRouter } from "next/navigation";

type P = { id: string; name: string; town: string };

// Phone-width navigation: the side menu becomes this dropdown.
export default function ProjectSwitcher({ projects, isClient, isAdmin, canCreate = isAdmin }: { projects: P[]; isClient: boolean; isAdmin: boolean; canCreate?: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const current =
    projects.find((p) => path.startsWith(`/projects/${p.id}`))?.id ??
    (["/team", "/projects/new", "/account"].includes(path) ? path : "/");
  // Clients: their own sections, no project list.
  if (isClient) {
    const job = projects.find((p) => path.startsWith(`/projects/${p.id}`)) ?? projects[0];
    const base = job ? `/projects/${job.id}` : "";
    const here = !job ? path : path === base || path.startsWith(`${base}/chats`) ? base : ["files", "proposals", "invoices"].map((s) => `${base}/${s}`).find((s) => path.startsWith(s)) ?? path;
    return (
      <select className="proj-select" aria-label="Go to" value={here} onChange={(e) => go(e.target.value)}>
        <option value="/">Home</option>
        {job && (
          <>
            <option value={base}>Messages</option>
            <option value={`${base}/files`}>Files</option>
            <option value={`${base}/proposals`}>Proposals</option>
            <option value={`${base}/invoices`}>Invoices</option>
          </>
        )}
        {projects.length > 1 && <optgroup label="Your Jobs">{projects.map((p) => <option key={p.id} value={`/projects/${p.id}`}>{p.name}</option>)}</optgroup>}
        <option value="/account">Your Account</option>
        <option value="signout">Sign Out</option>
        {![`/`, base, `${base}/files`, `${base}/proposals`, `${base}/invoices`, "/account"].includes(here) && <option value={here} hidden>{job?.name ?? "Here"}</option>}
      </select>
    );
  }

  function go(value: string) {
    if (value === "signout") {
      const form = document.getElementById("signout-form") as HTMLFormElement | null;
      form?.requestSubmit();
      return;
    }
    router.push(value.startsWith("/") ? value : `/projects/${value}`);
  }

  return (
    <select className="proj-select" aria-label="Go to" value={current} onChange={(e) => go(e.target.value)}>
      <option value="/">{isClient ? "Home" : "Dashboard"}</option>
      <optgroup label={isClient ? "Your Projects" : "Projects"}>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.town ? ` · ${p.town}` : ""}
          </option>
        ))}
        {canCreate && <option value="/projects/new">+ New Project</option>}
      </optgroup>
      <optgroup label="Manage">
        {isAdmin && <option value="/team">Team &amp; Access</option>}
        <option value="/account">Your Account</option>
        <option value="signout">Sign Out</option>
      </optgroup>
    </select>
  );
}
