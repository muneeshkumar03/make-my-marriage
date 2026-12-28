import { randomUUID } from "node:crypto";
import { after, NextResponse, type NextRequest } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { albumRequestLimited } from "@/modules/auth/rate-limit";
import { albumAction, AlbumError } from "@/modules/albums/service";
import { processPhoto } from "@/modules/photos/process";
export const runtime = "nodejs";
export const maxDuration = 60;

const maxBodyBytes = 4096;
const browserCookie = "album_rate_id";

async function readAlbumBody(request: Request) {
  const tooLarge = () => new AlbumError("Request exceeds 4096 bytes.", 413);
  if (Number(request.headers.get("content-length")) > maxBodyBytes)
    throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new AlbumError("Missing request body.");
  const bytes = new Uint8Array(maxBodyBytes);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > maxBodyBytes - length) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      bytes.subarray(0, length),
    );
    const input = JSON.parse(text);
    if (!input || typeof input.action !== "string")
      throw new AlbumError("Invalid request.");
    return input as Record<string, unknown>;
  } catch (error) {
    if (error instanceof AlbumError) throw error;
    throw new AlbumError("Invalid JSON request.");
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: NextRequest) {
  const reply = (body: unknown, status = 200) =>
    NextResponse.json(body, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  try {
    if (isDemoMode() || !requestHasSameOrigin(request))
      throw new AlbumError("Album unavailable.", 403);
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
    if (albumRequestLimited(ip))
      throw new AlbumError("Please wait before trying again.", 429);
    if (
      request.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() !== "application/json"
    )
      throw new AlbumError("Expected JSON.", 415);
    const input = await readAlbumBody(request);
    // This anonymous identifier grants no access. The token is checked separately.
    const existing = request.cookies.get(browserCookie)?.value;
    const browser =
      existing && /^[a-f0-9-]{36}$/.test(existing) ? existing : randomUUID();
    const result = await albumAction(input, { ip, browser }, (id) =>
      after(async () => {
        try {
          await processPhoto(id);
        } catch {
          console.warn("Photo job deferred to worker");
        }
      }),
    );
    const response = reply(result, "accepted" in result ? 202 : 200);
    if (input.token !== undefined && browser !== existing) {
      response.cookies.set(browserCookie, browser, {
        path: "/api/v1/album",
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production",
      });
    }
    return response;
  } catch (e) {
    if (e instanceof AlbumError) return reply({ error: e.message }, e.status);
    return reply(
      { error: "Album temporarily unavailable. Please try again." },
      503,
    );
  }
}
