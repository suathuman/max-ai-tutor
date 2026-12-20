// Presigned R2 upload URL. Source: MAX.md §16.5 "Chunk upload: 30 saniyelik
// parçalar halinde R2'ye yüklenir (presigned URL)".
import { NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getR2Client, getR2Bucket } from "../../../../lib/r2";

export async function POST(req: Request) {
  const body = (await req.json()) as {
    sessionId: string;
    track: "user" | "max";
    index: number;
    contentType: string;
  };
  if (!body.sessionId || !body.track) {
    return NextResponse.json({ error: "sessionId and track required" }, { status: 400 });
  }

  const bucket = getR2Bucket();
  const key = `sessions/${body.sessionId}/${body.track}/${String(body.index).padStart(4, "0")}.webm`;

  const client = getR2Client();
  const url = await getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: body.contentType || "audio/webm" }),
    { expiresIn: 300 },
  );

  return NextResponse.json({ url, key });
}
