import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { AdminActionError, addUser, applyAction, listUsers } from "@/lib/admin";

function failure(error: unknown) {
  if (error instanceof AdminActionError) return NextResponse.json({ error: error.message }, { status: error.status });
  throw error;
}

export async function GET(req: NextRequest) {
  const auth = await requireUser("ADMIN");
  if (auth.response) return auth.response;
  return NextResponse.json({ users: await listUsers(req.nextUrl.searchParams.get("q") ?? "") });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser("ADMIN");
  if (auth.response) return auth.response;
  try {
    return NextResponse.json({ user: await addUser(auth.user, await req.json().catch(() => ({}))) }, { status: 201 });
  } catch (error) { return failure(error); }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireUser("ADMIN");
  if (auth.response) return auth.response;
  try {
    await applyAction(auth.user, (await req.json().catch(() => null)) ?? {});
    return NextResponse.json({ ok: true });
  } catch (error) { return failure(error); }
}
