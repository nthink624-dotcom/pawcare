import type { Metadata } from "next";
import { MobileCompatibilityScreen } from "@petmanager/local-mobile";

export const metadata: Metadata = { referrer: "no-referrer" };

export default function MobileSocialCallbackPage() {
  return <MobileCompatibilityScreen screen="social-callback" />;
}
