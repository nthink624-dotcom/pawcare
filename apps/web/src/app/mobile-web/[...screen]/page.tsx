import { notFound } from "next/navigation";
import { MobileCompatibilityScreen } from "@petmanager/local-mobile";

export default async function MobileAccountPage({ params, searchParams }: {
  params: Promise<{ screen: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = (await params).screen.join("/");
  if (screen === "social-callback") {
    notFound();
  }
  return <MobileCompatibilityScreen screen={screen} searchParams={searchParams} />;
}
