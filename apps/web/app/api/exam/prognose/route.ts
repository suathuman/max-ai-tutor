// UZH-Prognose als JSON (2026-10-08) — uzh-prep (tools/max-bulgu-cek.js) liest sie für Takvim/Bericht.
import { NextResponse } from "next/server";
import { getDb } from "@max/db";
import { ladePrognose } from "../../../../lib/prognose";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID fehlt" }, { status: 500 });
  return NextResponse.json(await ladePrognose(getDb(), userId));
}
