import { GuestInvitation } from "@/components/guest-invitation";
export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function Page() {
  return <GuestInvitation />;
}
