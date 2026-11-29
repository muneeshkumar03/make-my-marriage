import { NextResponse, type NextRequest } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { listPublishedEventsBySlug } from "@/modules/events/repository";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  if (isDemoMode()) {
    return NextResponse.json(
      { error: { code: "DEMO_MODE", message: "Public event data is sample content." } },
      { status: 503 },
    );
  }
  const { slug } = await params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 100) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Wedding not found." } },
      { status: 404 },
    );
  }
  try {
    const result = await listPublishedEventsBySlug(slug);
    if (!result) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Wedding not found." } },
        { status: 404 },
      );
    }
    return NextResponse.json({
      data: {
        wedding: {
          id: result.wedding._id.toHexString(),
          name: result.wedding.name,
          slug: result.wedding.slug,
          timeZone: result.wedding.timeZone,
        },
        events: result.events.map((event) => ({
          id: event._id.toHexString(),
          name: event.name,
          description: event.description,
          startAt: event.startAt.toISOString(),
          endAt: event.endAt?.toISOString() ?? null,
          timeZone: event.timeZone,
          venue: event.venue,
          guestInstructions: event.guestInstructions,
        })),
      },
    });
  } catch {
    return NextResponse.json(
      { error: { code: "UNAVAILABLE", message: "Wedding details are temporarily unavailable." } },
      { status: 503 },
    );
  }
}
