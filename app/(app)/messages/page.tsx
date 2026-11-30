import Link from "next/link";
import { redirect } from "next/navigation";
import Avatar, { CompanyAvatar } from "@/components/Avatar";
import ChatView from "@/components/ChatView";
import { LockIcon, PeopleIcon } from "@/components/Icons";
import { getMe } from "@/lib/auth";
import { plainText, shortDate, timeLabel } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { myUnread } from "@/lib/unread";
import { isTeamRole, type Profile } from "@/lib/types";

export const metadata = { title: "Messages · Beshara OnSite" };
export const dynamic = "force-dynamic";

type Latest = { chat_id: string; project_id: string; chat_name: string; is_internal: boolean; message_id: string; author_id: string | null; body: string; created_at: string; imported_author?: string | null };

// Every conversation on every job you can see, newest first, like an inbox:
// the list on the left, the open conversation on the right. Unread first if
// you filter to it.
export default async function Messages({ searchParams }: { searchParams: Promise<{ chat?: string; show?: string }> }) {
  const me = await getMe();
  if (!isTeamRole(me.role)) redirect("/");
  const sp = await searchParams;
  const show = sp.show === "unread" ? "unread" : sp.show === "clients" ? "clients" : "all";
  const supabase = await createClient();
  const [{ data: latestData }, { data: peopleData }, { data: projectData }, unreadRows] = await Promise.all([
    supabase.rpc("latest_messages"),
    supabase.from("profiles").select("*"),
    supabase.from("projects").select("id, name, job_number"),
    myUnread(),
  ]);
  const people = Object.fromEntries(((peopleData ?? []) as Profile[]).map((p) => [p.id, p]));
  const projects = Object.fromEntries((projectData ?? []).map((p) => [p.id as string, p as { id: string; name: string; job_number: string | null }]));
  const unread = Object.fromEntries(((unreadRows ?? []) as { chat_id: string; unread: number }[]).map((u) => [u.chat_id, Number(u.unread)]));
  const all = ((latestData ?? []) as Latest[]).filter((l) => projects[l.project_id]).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const fromClient = (l: Latest) => !!l.author_id && people[l.author_id]?.role === "client";
  const list = all.filter((l) => (show === "unread" ? unread[l.chat_id] : show === "clients" ? fromClient(l) : true)).slice(0, 150);
  const open = all.find((l) => l.chat_id === sp.chat) ?? list[0];
  const href = (o: { chat?: string; show?: string }) => `/messages?${new URLSearchParams({ ...(o.show && o.show !== "all" ? { show: o.show } : {}), ...(o.chat ? { chat: o.chat } : {}) })}`;
  const unreadTotal = Object.values(unread).reduce((n, x) => n + x, 0);

  return (
    <div className="inbox">
      <div className="chat">
        <div className="chans" aria-label="Messages">
          <div className="inbox-h">
            <h1>Messages</h1>
            <div className="chips" role="group" aria-label="Show">
              <Link className="chip" href={href({ show: "all" })} aria-pressed={show === "all"}>All</Link>
              <Link className="chip" href={href({ show: "unread" })} aria-pressed={show === "unread"}>Unread{unreadTotal ? ` · ${unreadTotal}` : ""}</Link>
              <Link className="chip" href={href({ show: "clients" })} aria-pressed={show === "clients"}>From clients</Link>
            </div>
          </div>
          <div className="chans-list">
            {list.map((l) => {
              const who = l.author_id ? people[l.author_id] : undefined;
              const name = who?.full_name || who?.email || l.imported_author || "Beshara Builders";
              const p = projects[l.project_id];
              const count = unread[l.chat_id] ?? 0;
              return (
                <Link key={l.chat_id} href={href({ chat: l.chat_id, show })} className={`chan ${l.is_internal ? "int" : ""} ${count ? "unread" : ""}`} aria-current={open?.chat_id === l.chat_id ? "page" : undefined}>
                  {who ? <Avatar id={who.id} name={name} url={who.avatar_url} /> : <CompanyAvatar />}
                  <span className="chan-main">
                    <span className="chan-top">
                      <span className="chan-name">{name}</span>
                      {who?.role === "client" && <span className="tagc">Client</span>}
                      <time className="chan-when" style={{ marginLeft: "auto" }}>{shortDate(l.created_at)}</time>
                      {count ? <span className="ucount" aria-label={`${count} new`}>{count > 99 ? "99+" : count}</span> : null}
                    </span>
                    <span className="inbox-where">
                      <span className="ic" aria-hidden="true">{l.is_internal ? <LockIcon /> : <PeopleIcon />}</span>
                      {p.job_number ? `${p.job_number} · ` : ""}{p.name} · {l.chat_name}
                    </span>
                    <span className="chan-prev">{plainText(l.body) || "Sent an attachment"}</span>
                  </span>
                </Link>
              );
            })}
            {!list.length && <div className="empty">{show === "unread" ? "You're all caught up." : "No messages yet."}</div>}
          </div>
        </div>
        {open ? (
          <ChatView key={open.chat_id} projectId={open.project_id} chatId={open.chat_id} />
        ) : (
          <div className="chat-pane chat-none">Pick a conversation.</div>
        )}
      </div>
    </div>
  );
}
