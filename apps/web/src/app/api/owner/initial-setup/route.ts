import { NextRequest, NextResponse } from "next/server";

import { PATCH as saveHours } from "@/app/api/owner/initial-setup/hours/route";
import { PATCH as saveStaff } from "@/app/api/staff-members/route";
import { assertOwnerOrManager, OwnerApiError, requireOwnerShop } from "@/server/owner-api-auth";

export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (
    !body ||
    (body.step !== "hours" && body.step !== "staff") ||
    !body.payload || typeof body.payload !== "object" || Array.isArray(body.payload) ||
    typeof body.payload.shopId !== "string" || !body.payload.shopId.trim()
  ) {
    return NextResponse.json({ message: "초기 설정 내용을 확인해 주세요." }, { status: 400 });
  }

  try {
    const owner = await requireOwnerShop(request, body.payload.shopId);
    assertOwnerOrManager(owner);
    const headers = new Headers(request.headers);
    headers.delete("content-length");
    const handler = body.step === "hours" ? saveHours : saveStaff;
    const resource = body.step === "hours" ? "/api/owner/initial-setup/hours" : "/api/staff-members";
    const response = await handler(new NextRequest(new URL(resource, request.url), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ ...body.payload, shopId: owner.shopId }),
    }));
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    if (error instanceof OwnerApiError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    return NextResponse.json({ message: "설정을 저장하지 못했어요. 다시 시도해 주세요." }, { status: 500 });
  }
}
