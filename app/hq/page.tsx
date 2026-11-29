import { redirect } from "next/navigation";

// HQ is now part of the OnSite dashboard: one place to land after signing in.
// The old address (hq.besharabuilders.com) sends people there.
export default function HQ() {
  redirect(process.env.NEXT_PUBLIC_SITE_URL ?? "https://onsite.besharabuilders.com");
}
