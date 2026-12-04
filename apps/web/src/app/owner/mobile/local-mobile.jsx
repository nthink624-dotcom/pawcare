import "./local-mobile.css";
import NativeSafeAreaPlatform from "../../../../../mobile/src/components/platform/native-safe-area-platform";

function MobileSurface({ children }) {
  return (
    <div className="pm-local-mobile-owner owner-font">
      <NativeSafeAreaPlatform />
      {children}
    </div>
  );
}

export async function LocalMobileOwner() {
  const { default: MobileOwner } = await import("../../../../../mobile/src/app/owner/mobile/page");
  return <MobileSurface><MobileOwner /></MobileSurface>;
}

export async function LocalMobileOwnerDemo() {
  const { default: MobileDemo } = await import("../../../../../mobile/src/app/demo/owner-mobile/page");
  return <MobileSurface><MobileDemo /></MobileSurface>;
}

export async function MobileCompatibilityScreen({ screen, searchParams }) {
  const load = {
    "login": () => import("../../../../../mobile/src/app/login/page"),
    "login/find-email": () => import("../../../../../mobile/src/app/login/find-email/page"),
    "login/reset": () => import("../../../../../mobile/src/app/login/reset/page"),
    "signup": () => import("../../../../../mobile/src/app/signup/page"),
    "m/intro": () => import("../../../../../mobile/src/app/m/intro/page"),
    "social-callback": () => import("../../../../../mobile/src/app/auth/social/callback/[attempt]/page"),
  }[screen];
  const { default: Page } = await load();
  return <MobileSurface><Page searchParams={searchParams} /></MobileSurface>;
}
