import "./local-mobile.css";
import { notFound } from "next/navigation";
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
  const screens = {
    "login": () => import("../../../../../mobile/src/app/login/page"),
    "login/find-email": () => import("../../../../../mobile/src/app/login/find-email/page"),
    "login/reset": () => import("../../../../../mobile/src/app/login/reset/page"),
    "signup": () => import("../../../../../mobile/src/app/signup/page"),
    "m/intro": () => import("../../../../../mobile/src/app/m/intro/page"),
    "social-callback": () => import("../../../../../mobile/src/app/auth/social/callback/[attempt]/page"),
    "admin/alimtalk": () => import("../../../../../mobile/src/app/admin/alimtalk/page"),
    "demo/book": () => import("../../../../../mobile/src/app/demo/book/page"),
    "demo/book/info": () => import("../../../../../mobile/src/app/demo/book/info/page"),
    "demo/book/manage": () => import("../../../../../mobile/src/app/demo/book/manage/page"),
    "demo/book/start": () => import("../../../../../mobile/src/app/demo/book/start/page"),
    "demo/owner": () => import("../../../../../mobile/src/app/demo/owner/page"),
    "demo/staff-mobile": () => import("../../../../../mobile/src/app/demo/staff-mobile/page"),
    "owner/demo": () => import("../../../../../mobile/src/app/owner/demo/page"),
    "owner/mobile/mongshop": () => import("../../../../../mobile/src/app/owner/mobile/mongshop/page"),
    "owner/web-preview": () => import("../../../../../mobile/src/app/owner/web-preview/page"),
  };
  if (!Object.hasOwn(screens, screen)) notFound();
  const { default: Page } = await screens[screen]();
  return <MobileSurface><Page searchParams={searchParams} /></MobileSurface>;
}
