import Link from "next/link";
import Avatar, { CompanyAvatar } from "@/components/Avatar";
import Hero from "@/components/Hero";
import NotifyPrompt from "@/components/NotifyPrompt";
import { getMe } from "@/lib/auth";
import { getPreview } from "@/lib/preview";
import { getViewAs } from "@/lib/viewas";
import { PHASES, ROLE_LABEL, STAGES, stageNumber } from "@/lib/constants";
import { LEAD_FILTER } from "@/lib/jobs";
import { dayLabel, fileExt, isImage, plainText, plural, shortDate, todayLabel } from "@/lib/format";
import { signUrls } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { myUnread } from "@/lib/unread";
import MarkAllRead from "@/components/MarkAllRead";
import { isSeniorPm } from "@/lib/senior";
import { chatClientsFor } from "@/lib/chat-clients";
import { isAdminRole, isTeamRole, type FileRow, type Profile } from "@/lib/types";
import { ChatIcon, DocIcon, GridIcon } from "@/components/Icons";
import ReadyToSend from "@/components/ReadyToSend";
import { readyToSend, reportWeek } from "@/lib/reports";
import { allowed, can } from "@/lib/permissions";
import { DUE_HOUR, isWeekday, loadChecklistStatus, njNow } from "@/lib/checklist";
import { createAdminClient } from "@/lib/supabase/admin";
import { TEAM_APPS } from "@/lib/apps";
import Checklist from "@/app/hq/Checklist";
import TeamBoard from "@/app/hq/TeamBoard";
import "@/app/hq/hq.css";
import { getAccess } from "@/lib/access";
import { recentActivity, type Activity } from "@/lib/activity";

const TEAM_COPY = "Your jobs, today's daily logs, client conversations and progress reports, all in one place.";
// The team's jobs on the dashboard, in sections by status.
const JOB_SECTIONS = ["Construction", "Permitting", "Preconstruction", "Approved", "Complete"] as const;
const TOOL_KEYS = ["reports", "pco-log", "look-ahead"];
const CLIENT_COPY =
  "Stay in touch with your Beshara team throughout your buildout. Progress reports, questions, selections and the schedule, all in one conversation, plus key documents like your plans.";

type ProjectRow = { id: string; name: string; town: string; scope: string | null; phase: number; status: string | null; project_members: { user_id: string }[] };
type Latest = { chat_id: string; project_id: string; chat_name: string; is_internal: boolean; author_id: string | null; body: string; created_at: string; imported?: boolean; imported_author?: string | null };

function PhaseBar({ phase }: { phase: number }) {
  return (
    <div className="bar" aria-hidden="true">
      {STAGES.map((_, i) => (
        <i key={i} className={i < stageNumber(phase) - 1 ? "on" : i === stageNumber(phase) - 1 ? "now" : ""} />
      ))}
    </div>
  );
}

function FileList({ files, projectNames, urls }: { files: FileRow[]; projectNames?: Record<string, string>; urls: Record<string, string> }) {
  return (
    <ul className="flist" style={{ borderTop: 0 }}>
      {files.map((f) => (
        <li key={f.id}>
          <a href={urls[f.storage_path] ?? `/projects/${f.project_id}/files`} target={urls[f.storage_path] ? "_blank" : undefined} rel="noreferrer">
            <span className="ext">{fileExt(f.name)}</span>
            <span style={{ minWidth: 0 }}>
              <span className="nm" style={{ display: "block" }}>{f.name}</span>
              <span className="sm">
                {projectNames ? `${projectNames[f.project_id] ?? ""} · ` : ""}
                {shortDate(f.created_at)}
              </span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Photos({ files, urls }: { files: FileRow[]; urls: Record<string, string> }) {
  return (
    <div className="thumbs">
      {files.map((f) => (
        <a key={f.id} className="thumb" href={urls[f.storage_path]} target="_blank" rel="noreferrer" title={f.name}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={urls[f.storage_path]} alt={f.name} loading="lazy" />
        </a>
      ))}
    </div>
  );
}

export default async function Dashboard() {
  const me = await getMe();
  const preview = await getPreview();
  if (preview) return <ClientDashboard viewerName="" projectId={preview} />;
  // Viewing as someone: their dashboard, limited to their projects.
  const viewAs = await getViewAs();
  if (viewAs?.isClient) return <ClientDashboard viewerName={viewAs.profile.full_name} projectId={viewAs.projectIds?.[0] ?? NO_PROJECT} viewerId={viewAs.profile.id} />;
  if (viewAs) return <TeamDashboard me={viewAs.profile} only={viewAs.projectIds} />;
  return me.role === "client" ? <ClientDashboard viewerName={me.full_name} /> : <TeamDashboard me={me} />;
}

const NO_PROJECT = "00000000-0000-0000-0000-000000000000";
const ACT_ICON: Record<Activity["kind"], string> = { message: "💬", file: "📎", log: "📝", view: "👁", signed: "✍️", declined: "✕", payment: "$", finish: "✓" };
function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)}h ago`;
  const d = Math.round(m / 1440);
  return d === 1 ? "yesterday" : d < 7 ? `${d} days ago` : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// `only` limits it to these projects (when viewing as a PM).
async function TeamDashboard({ me, only = null }: { me: Profile; only?: string[] | null }) {
  const supabase = await createClient();
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  const ids = only ? (only.length ? only : [NO_PROJECT]) : null;
  // Leads live in the office tools, not on the OnSite dashboard.
  let projectsQ = supabase.from("projects").select("id, name, town, scope, phase, status, project_members(user_id)").not("status", "in", LEAD_FILTER).order("created_at");
  let filesQ = supabase.from("files").select("*").order("created_at", { ascending: false }).limit(40);
  let weekQ = supabase.from("files").select("id", { count: "exact", head: true }).gte("created_at", weekAgo);
  if (ids) {
    projectsQ = projectsQ.in("id", ids);
    filesQ = filesQ.in("project_id", ids);
    weekQ = weekQ.in("project_id", ids);
  }
  const [{ data: projectsData }, { data: peopleData }, { data: latestData }, { data: filesData }, { count: weekCount }, { data: unreadData }] = await Promise.all([
    projectsQ,
    supabase.from("profiles").select("*"),
    supabase.rpc("latest_messages"),
    filesQ,
    weekQ,
    myUnread().then((data) => ({ data })),
  ]);
  const unreadRows = ((unreadData ?? []) as { chat_id: string; project_id: string; unread: number }[]).filter((u) => !ids || ids.includes(u.project_id));
  const unreadProjects = new Set(unreadRows.map((u) => u.project_id));
  const projects = (projectsData ?? []) as ProjectRow[];
  const people = Object.fromEntries(((peopleData ?? []) as Profile[]).map((p) => [p.id, p]));
  const owners = Object.values(people).filter((p) => p.role === "owner");
  const projectNames = Object.fromEntries(projects.map((p) => [p.id, p.name]));
  // Chats with messages you haven't read, newest first.
  const unreadCount = Object.fromEntries(unreadRows.map((u) => [u.chat_id, Number(u.unread)]));
  const unread = ((latestData ?? []) as Latest[])
    .filter((l) => unreadCount[l.chat_id])
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const unreadTotal = unread.reduce((n, l) => n + unreadCount[l.chat_id], 0);
  const files = (filesData ?? []) as FileRow[];
  const photos = files.filter((f) => isImage(f.mime_type, f.name)).slice(0, 6);
  const docs = files.filter((f) => !isImage(f.mime_type, f.name)).slice(0, 5);
  const urls = await signUrls(supabase, [...photos, ...docs].map((f) => f.storage_path));
  const admin = isAdminRole(me.role);
  const seesAll = admin || (!only && me.role === "construction" && (await isSeniorPm(me.id)));
  const first = me.full_name.split(" ")[0] || "there";

  // From HQ: progress reports waiting, and today's daily logs.
  const canSend = await allowed(me.role, "pm_send_reports");
  let reviewQ = supabase.from("weekly_reports").select("id", { count: "exact", head: true }).eq("week_start", reportWeek(undefined, { admin }) ?? "1900-01-01").eq("status", "draft");
  if (ids) reviewQ = reviewQ.in("project_id", ids);
  const [{ count: toReview }, ready] = await Promise.all([reviewQ, canSend ? readyToSend(supabase, ids) : Promise.resolve([])]);
  const today = njNow();
  const workday = isWeekday(today.weekday);
  const seesBoard = seesAll;
  const { people: lists, jobtreadOk, unassigned } = workday
    ? await loadChecklistStatus(createAdminClient(), today.day, seesBoard ? undefined : me.id)
    : { people: [], jobtreadOk: true, unassigned: [] };
  const mine = me.role === "construction" ? (lists.find((p) => p.userId === me.id)?.items ?? []) : null;
  const mineOpen = mine ? mine.filter((i) => !i.done).length : 0;
  const late = today.hour >= DUE_HOUR;
  const reportsUrl = TEAM_APPS.find((a) => a.key === "reports")?.url;
  const tools = TEAM_APPS.filter((a) => TOOL_KEYS.includes(a.key) && (!a.roles || a.roles.includes(me.role)));
  const access = only ? null : await getAccess();
  // Notes: open to-dos assigned to you, and the newest note on each job (fails quietly before the database update).
  let todoQ = supabase.from("note_todos").select("id, text, due_on, project_id, note_id").eq("assignee_id", me.id).is("done_at", null).order("due_on", { ascending: true, nullsFirst: false }).limit(8);
  let noteQ = supabase.from("job_notes").select("id, body, project_id, created_at, author_id, note_todos(done_at)").order("created_at", { ascending: false }).limit(40);
  if (ids) { todoQ = todoQ.in("project_id", ids); noteQ = noteQ.in("project_id", ids); }
  const [{ data: myTodos }, { data: noteRows }] = await Promise.all([todoQ, noteQ]);
  const latestNotes = ((noteRows ?? []) as { id: string; body: string; project_id: string; created_at: string; author_id: string | null; note_todos: { done_at: string | null }[] }[])
    .filter((n, i, all) => all.findIndex((x) => x.project_id === n.project_id) === i)
    .slice(0, 4);
  const activity = await recentActivity(supabase, { seesNumbers: !!access?.seesNumbers, views: !!access?.clientActivity, payments: !!access?.invoicing, only: ids });
  const sectionOf = (p: ProjectRow) => ((JOB_SECTIONS as readonly string[]).includes(p.status ?? "") ? p.status! : p.phase === 4 ? "Complete" : p.phase === 2 ? "Construction" : p.phase === 1 ? "Permitting" : "Preconstruction");

  return (
    <div className="dash">
      <Hero name={first} eyebrow={`Beshara OnSite · ${todayLabel()}`} copy={TEAM_COPY}>
        <a className="feat" href="#unread"><ChatIcon />{unreadTotal ? plural(unreadTotal, "Unread Message") : "Messages All Caught Up"}</a>
        <a className="feat" href={reportsUrl} target="_blank" rel="noreferrer"><DocIcon />{ready.length ? `${plural(ready.length, "Report")} Ready to Send` : toReview ? `${plural(toReview, "Report")} to Review` : "No Reports Waiting"}</a>
        {mine && workday && mine.length ? (
          <a className="feat" href="#today"><GridIcon />{mineOpen ? `${plural(mineOpen, "Daily Log")} ${late ? "Missing" : "Due"} Today` : "All Daily Logs In Today"}</a>
        ) : (
          <span className="feat"><GridIcon />{plural(projects.filter((p) => sectionOf(p) !== "Complete").length, "Active Job")}</span>
        )}
      </Hero>
      <NotifyPrompt />
      {canSend && (admin || ready.length > 0) && <ReadyToSend reports={ready} canSend={!ids} />}
      {workday && !jobtreadOk && <p className="hq-warn" role="status">Couldn&apos;t reach JobTread just now, so today&apos;s daily logs may not show as checked in. Reload in a minute.</p>}
      {workday && mine && mine.length > 0 && <div id="today"><Checklist items={mine} site="" late={late} /></div>}
      {workday && seesBoard && <TeamBoard lists={lists} unassigned={unassigned} site="" late={late} canManage={admin} />}
      <section className="hello">
        <p className="summary">
          <span className="today">{todayLabel()}</span> ·{" "}
          {unreadTotal ? <span className="warn">{plural(unreadTotal, "unread message")}</span> : "No unread messages"}{" "}
          {seesAll ? `across all ${plural(projects.length, "job")}` : `on your ${plural(projects.length, "job")}`}, and {plural(weekCount ?? 0, "new file")} this week.
        </p>
      </section>
      <div className="dgrid">
        <div className="col">
          <section>
            <div className="sec-h" id="unread"><h2>Unread Messages</h2>{unread.length && !ids ? <MarkAllRead /> : <span>Newest First</span>}</div>
            <div className="box">
              {unread.length ? (
                unread.map((n) => {
                  const who = n.author_id ? people[n.author_id] : undefined;
                  const name = who?.full_name || n.imported_author || "Beshara Builders";
                  return (
                    <Link key={n.chat_id} className="need" href={`/projects/${n.project_id}/chats/${n.chat_id}`}>
                      <Avatar id={who?.id ?? n.chat_id} name={name} url={who?.avatar_url} />
                      <span style={{ minWidth: 0 }}>
                        <span className="t">{name} · {projectNames[n.project_id] ?? ""} · {n.chat_name}</span>
                        <span className="s" style={{ display: "block" }}>{plainText(n.body) || "Sent an attachment"}</span>
                      </span>
                      <span className="reply">{unreadCount[n.chat_id]} new →</span>
                    </Link>
                  );
                })
              ) : (
                <div className="empty">You&apos;re all caught up.</div>
              )}
            </div>
          </section>
          {(((myTodos ?? []).length > 0) || latestNotes.length > 0) && (
            <section>
              <div className="sec-h"><h2>Notes &amp; To-Dos</h2><span>Team only</span></div>
              <div className="box">
                {(myTodos ?? []).length > 0 && (
                  <>
                    <div className="dash-sec"><span>Assigned to you</span><span className="pg-count">{(myTodos ?? []).length}</span></div>
                    <ul className="act">
                      {(myTodos ?? []).map((t) => (
                        <li key={t.id}>
                          <Link href={`/projects/${t.project_id}/notes`}>
                            <span className="act-ic log" aria-hidden="true">☐</span>
                            <span style={{ minWidth: 0 }}><span className="t">{projectNames[t.project_id] ?? "A job"}</span><span className="s">{t.text}</span></span>
                            <span className="act-when">{t.due_on ? `Due ${new Date(`${t.due_on}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {latestNotes.length > 0 && (
                  <>
                    <div className="dash-sec"><span>Latest notes</span></div>
                    <ul className="act">
                      {latestNotes.map((n) => {
                        const open = n.note_todos.filter((t) => !t.done_at).length;
                        return (
                          <li key={n.id}>
                            <Link href={`/projects/${n.project_id}/notes`}>
                              <span className="act-ic" aria-hidden="true">✎</span>
                              <span style={{ minWidth: 0 }}>
                                <span className="t"><b>{(n.author_id && people[n.author_id]?.full_name) || "Someone"}</b> · {projectNames[n.project_id] ?? "A job"}{open ? ` · ${open} open to-do${open === 1 ? "" : "s"}` : ""}</span>
                                <span className="s">{n.body || "To-dos"}</span>
                              </span>
                              <span className="act-when">{ago(n.created_at)}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            </section>
          )}
          <section>
            <div className="sec-h"><h2>Recent Activity</h2><span>Last 2 Weeks</span></div>
            <div className="box">
              {activity.length ? (
                <ul className="act">
                  {activity.map((a, i) => (
                    <li key={i}>
                      <Link href={a.href}>
                        <span className={`act-ic ${a.kind}`} aria-hidden="true">{ACT_ICON[a.kind]}</span>
                        <span style={{ minWidth: 0 }}>
                          <span className="t"><b>{a.who}</b> · {projectNames[a.projectId] ?? "A job"}</span>
                          <span className="s">{a.text}</span>
                        </span>
                        <span className="act-when">{ago(a.at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="empty">Customer messages, payments, signed proposals and daily logs show up here.</div>
              )}
            </div>
          </section>

        </div>
        <aside className="col">
          {tools.length > 0 && (
            <section>
              <div className="sec-h"><h2>Tools</h2></div>
              <div className="box dash-tools">
                {tools.map((t) => (
                  <a key={t.key} href={t.url} {...(t.external ? { target: "_blank", rel: "noreferrer" } : {})}>
                    <b>{t.name} <span className="navi-ext">↗</span></b>
                    <small>{t.blurb}</small>
                  </a>
                ))}
              </div>
            </section>
          )}
          {photos.length > 0 && (
            <section>
              <div className="sec-h"><h2>Recent Photos</h2></div>
              <div className="box"><Photos files={photos} urls={urls} /></div>
            </section>
          )}
          <section>
            <div className="sec-h"><h2>Recent Files</h2></div>
            <div className="box">
              {docs.length ? <FileList files={docs} projectNames={projectNames} urls={urls} /> : <div className="empty">Files you upload show up here.</div>}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

// projectId is set when the team is previewing a project as its client.
async function ClientDashboard({ viewerName, projectId, viewerId }: { viewerName: string; projectId?: string; viewerId?: string }) {
  const supabase = await createClient();
  const base = supabase.from("projects").select("id, name, town, scope, phase, primary_client_id");
  const { data: projectData } = projectId ? await base.eq("id", projectId) : await base.order("created_at").limit(1);
  const project = projectData?.[0];
  if (!project) {
    return (
      <div className="dash">
        <Hero name={viewerName || "there"} eyebrow="Beshara OnSite" copy={CLIENT_COPY} />
        <div className="box empty">Your project will appear here as soon as Beshara Builders adds you to it.</div>
      </div>
    );
  }
  const [{ data: msgData }, { data: peopleData }, { data: membersData }, { data: filesData }, only] = await Promise.all([
    supabase.from("messages").select("id, body, created_at, author_id, posted_as, chat_id, chats!inner(name, is_internal), files(name)").eq("project_id", project.id).eq("chats.is_internal", false).order("created_at", { ascending: false }).limit(40),
    supabase.from("profiles").select("*"),
    supabase.from("project_members").select("user_id").eq("project_id", project.id),
    supabase.from("files").select("*, messages(chat_id)").eq("project_id", project.id).eq("is_internal", false).order("created_at", { ascending: false }).limit(20),
    projectId ? chatClientsFor(supabase, project.id) : Promise.resolve({} as Record<string, string[]>),
  ]);
  // Looking as a client (preview or View As): only the chats they're in. A
  // signed-in client only ever gets those from the database anyway.
  const viewer = viewerId ?? project.primary_client_id;
  const inChat = (chatId: string | null | undefined) => !projectId || !chatId || !only[chatId] || (!!viewer && only[chatId].includes(viewer));
  const people = Object.fromEntries(((peopleData ?? []) as Profile[]).map((p) => [p.id, p]));
  const name = projectId ? (project.primary_client_id && people[project.primary_client_id]?.full_name) || "" : viewerName;
  type Msg = { id: string; body: string; created_at: string; author_id: string | null; posted_as: string | null; chat_id: string; chats: { name: string } | null; files: { name: string }[] };
  const updates = ((msgData ?? []) as unknown as Msg[]).filter((m) => inChat(m.chat_id) && m.author_id && people[m.author_id] && isTeamRole(people[m.author_id].role)).slice(0, 4);
  const team = [
    ...Object.values(people).filter((p) => p.role === "owner"),
    ...(membersData ?? []).map((m) => people[m.user_id]).filter((p) => p && p.role === "construction"),
  ];
  const files = ((filesData ?? []) as (FileRow & { messages: { chat_id: string } | null })[]).filter((f) => inChat(f.messages?.chat_id));
  const photos = files.filter((f) => isImage(f.mime_type, f.name)).slice(0, 3);
  const docs = files.filter((f) => !isImage(f.mime_type, f.name)).slice(0, 4);
  const urls = await signUrls(supabase, [...photos, ...docs].map((f) => f.storage_path));
  const { data: proposals } = await supabase.rpc("client_proposals", { p_project: project.id });
  const waiting = ((proposals ?? []) as { id: string; kind: string; status: string }[]).filter((p) => p.status === "pending");
  const seesInvoices = await can({ role: "client" }, "client_invoices");
  const { data: invData } = await supabase.rpc("client_invoices", { p_project: project.id });
  const invoices = (Array.isArray(invData) ? invData : []) as { amount: number; paid_total: number }[];
  const billed = invoices.reduce((n, i) => n + Number(i.amount), 0);
  const balance = billed - invoices.reduce((n, i) => n + Number(i.paid_total), 0);
  const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

  return (
    <div className="dash">
      <Hero name={name || "there"} eyebrow={`Beshara OnSite · ${project.name}`} copy={CLIENT_COPY} />
      {!projectId && <NotifyPrompt />}
      {waiting.length > 0 && (
        <Link className="clientnote" href={`/projects/${project.id}/proposals?doc=${waiting[0].id}`} style={{ textDecoration: "none" }}>
          <span>{waiting.length === 1 ? `Your ${waiting[0].kind.toLowerCase()} is ready to review and sign.` : `${waiting.length} proposals are waiting for your signature.`}</span>
          <span className="linkbtn">Review and sign</span>
        </Link>
      )}
      <section className="hello">
        <p className="summary">
          Your project is in <b>{PHASES[project.phase]}</b>, step {stageNumber(project.phase)} of {STAGES.length}. Everything your Beshara team shares with you is here.
        </p>
      </section>
      <div className="box">
        <div className="steps">
          {STAGES.map((ph, i) => (
            <div key={ph} className={`step ${i < stageNumber(project.phase) - 1 ? "done" : i === stageNumber(project.phase) - 1 ? "now" : ""}`}>
              <i />
              <span>{PHASES[ph]}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="dgrid">
        <div className="col">
          <section>
            <div className="sec-h"><h2>Latest from Your Team</h2></div>
            <div className="box">
              {updates.length ? (
                updates.map((m) => {
                  const company = m.posted_as === "company";
                  const who = people[m.author_id!];
                  const name = company ? "Beshara Builders" : who.full_name;
                  return (
                    <div key={m.id} className="upd">
                      {company ? <CompanyAvatar /> : <Avatar id={who.id} name={who.full_name || who.email} url={who.avatar_url} />}
                      <div style={{ minWidth: 0 }}>
                        <div className="t">
                          <b style={{ color: "var(--ink)" }}>{name}</b> · {dayLabel(m.created_at)} · in{" "}
                          <Link className="reply" href={`/projects/${project.id}/chats/${m.chat_id}`}>{m.chats?.name}</Link>
                        </div>
                        <div className="body">{plainText(m.body) || m.files.map((f) => f.name).join(", ") || "Sent an attachment"}</div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="empty">Updates from your Beshara team will show up here.</div>
              )}
            </div>
          </section>
        </div>
        <aside className="col">
          <section>
            <div className="sec-h"><h2>Recent Files</h2></div>
            <div className="box">
              {photos.length > 0 && <Photos files={photos} urls={urls} />}
              {docs.length > 0 && <FileList files={docs} urls={urls} />}
              {!files.length && <div className="empty">Documents your team shares will show up here.</div>}
            </div>
          </section>
          {seesInvoices && <section>
            <div className="sec-h"><h2>Invoices</h2><Link className="linkbtn" href={`/projects/${project.id}/invoices`}>View all</Link></div>
            <Link className="box dash-inv" href={`/projects/${project.id}/invoices`}>
              {invoices.length ? (
                <>
                  <span><small>Billed</small><b>{money(billed)}</b></span>
                  <span className={balance > 0.005 ? "due" : ""}><small>Balance</small><b>{money(balance)}</b></span>
                </>
              ) : (
                <span className="empty" style={{ gridColumn: "1 / -1" }}>No invoices yet.</span>
              )}
            </Link>
          </section>}
          <section>
            <div className="sec-h"><h2>Your Beshara Team</h2></div>
            <div className="box team">
              {team.map((p) => (
                <div key={p.id} className="member">
                  <Avatar id={p.id} name={p.full_name || p.email} url={p.avatar_url} />
                  <div><b>{p.full_name || p.email}</b><small>{ROLE_LABEL[p.role]}</small></div>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
      <p className="tagline">Building the spaces where care happens.</p>
    </div>
  );
}
