import "server-only";
import { createAdminClient } from "./supabase/admin";

// How proposals, change orders and additional scope look: a cover photo, the
// two color bands on the cover, and the Prepared By block. Edited on
// Office → Documents → Proposal look. Each document template keeps its own
// intro and terms.
export type Branding = { cover_url: string | null; band: string; accent: string; prepared_by: string[] };
export const DEFAULT_BRANDING: Branding = { cover_url: null, band: "#415A50", accent: "#D2DB9F", prepared_by: ["Beshara Builders"] };
const KEY = "proposal_branding";

export async function getBranding(): Promise<Branding> {
  const { data } = await createAdminClient().from("app_settings").select("value").eq("key", KEY).maybeSingle();
  try {
    return { ...DEFAULT_BRANDING, ...(data?.value ? (JSON.parse(String(data.value)) as Partial<Branding>) : {}) };
  } catch {
    return DEFAULT_BRANDING;
  }
}

const hex = (s: string, d: string) => (/^#[0-9a-f]{6}$/i.test(s.trim()) ? s.trim() : d);
export async function saveBranding(b: Branding) {
  const clean: Branding = {
    cover_url: b.cover_url && /^https:\/\//.test(b.cover_url) ? b.cover_url.slice(0, 600) : null,
    band: hex(b.band, DEFAULT_BRANDING.band),
    accent: hex(b.accent, DEFAULT_BRANDING.accent),
    prepared_by: b.prepared_by.map((l) => l.trim().slice(0, 120)).filter(Boolean).slice(0, 8),
  };
  const { error } = await createAdminClient().from("app_settings").upsert({ key: KEY, value: JSON.stringify(clean) });
  if (error) throw new Error("Couldn't save the proposal look. Try again.");
}
