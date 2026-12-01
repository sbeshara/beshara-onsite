"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Signing from the emailed link. The record keeps the name, the drawn
// signature, the time, and where it was signed from (IP address and device).
export async function signByToken(token: string, name: string, signature: string): Promise<{ error?: string; ok?: string }> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "").split(",")[0].trim();
  const { error } = await (await createClient()).rpc("sign_by_token", { p_token: token, p_name: name, p_signature: signature, p_from: h.get("user-agent") ?? "", p_ip: ip });
  if (error) return { error: error.message.replace(/^.*?: /, "") || "Couldn't sign. Try again." };
  revalidatePath(`/sign/${token}`);
  return { ok: "Signed. Thank you!" };
}

export async function declineByToken(token: string, reason: string): Promise<{ error?: string; ok?: string }> {
  const { error } = await (await createClient()).rpc("decline_by_token", { p_token: token, p_reason: reason });
  if (error) return { error: "Couldn't record that. Try again." };
  revalidatePath(`/sign/${token}`);
  return { ok: "Thanks for letting us know. Beshara Builders will follow up." };
}
