declare module "@petmanager/local-mobile" {
  import type { ReactElement } from "react";

  export function LocalMobileOwner(): Promise<ReactElement>;
  export function LocalMobileOwnerDemo(): Promise<ReactElement>;
  export function MobileCompatibilityScreen(props: {
    screen: "login" | "login/find-email" | "login/reset" | "signup" | "m/intro" | "social-callback";
    searchParams?: Promise<Record<string, string | string[] | undefined>>;
  }): Promise<ReactElement>;
}
