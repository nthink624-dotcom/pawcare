import type { NextRequest } from "next/server";
import { getMongshopBookings } from "@/server/local-mobile-api";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const localHosts = ["localhost", "127.0.0.1", "[::1]"];
  if (process.env.NODE_ENV !== "development" || !localHosts.includes(request.nextUrl.hostname)) {
    return Response.json({ message: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  return getMongshopBookings();
}
