import { NextResponse } from "next/server";
import { getUid, isMember } from "@/lib/server/admin";
import { processYearWrapped } from "@/lib/server/wrapped";

/** Opening the app during the New Year season asks whether this baby's year has a Wrapped. */
export async function POST(req: Request) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { babyId, year } = await req.json();
  if (typeof babyId !== "string" || !Number.isInteger(year) || !(await isMember(uid, babyId))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json({ available: await processYearWrapped(babyId, year) });
}
