import { ObjectId } from "mongodb";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { resolveHouseholdWorkspace } from "@/modules/guests/api-access";
import { id, list, detail, mutate, TaskError } from "@/modules/tasks/service";
export const runtime = "nodejs";
async function handle(
  req: Request,
  { params }: { params: Promise<{ weddingId: string; path?: string[] }> },
) {
  const fail = (message: string, status: number) =>
    Response.json({ error: { message } }, { status });
  const { weddingId, path = [] } = await params;
  const method = req.method;
  if (method !== "GET" && !requestHasSameOrigin(req))
    return fail("Request rejected.", 403);
  const access = await resolveHouseholdWorkspace(weddingId);
  if (!access.ok)
    return fail(
      "Task access unavailable.",
      access.reason === "unavailable"
        ? 503
        : access.reason === "unauthenticated"
          ? 401
          : 403,
    );
  const { membership, user, weddingObjectId } = access.workspace;
  if (!["admin", "manager"].includes(membership.role))
    return fail("Forbidden.", 403);
  const scope = {
    weddingId: weddingObjectId,
    actorId: user.id,
    admin: membership.role === "admin",
  };
  try {
    if (path.length > 2 || (path.length === 2 && path[1] !== "comments"))
      return fail("Unknown route.", 404);
    const taskId = path.length ? id(path[0]) : null;
    if (method === "GET") {
      const cursor = new URL(req.url).searchParams.get("before");
      const before = cursor ? id(cursor) : null;
      const data = taskId
        ? await detail(scope, taskId, before)
        : await list(scope, before);
      return Response.json(
        { data },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const action =
      method === "POST"
        ? path.length === 0
          ? "create"
          : path.length === 2
            ? "comment"
            : null
        : path.length === 1
          ? method === "DELETE"
            ? "delete"
            : "edit"
          : null;
    if (!action) return fail("Unsupported task action.", 405);
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
      return fail("Send JSON.", 415);
    if (Number(req.headers.get("content-length")) > 32768)
      return fail("Request too large.", 413);
    const raw = await req.text();
    if (raw.length > 32768) return fail("Request too large.", 413);
    let input;
    try {
      input = JSON.parse(raw);
    } catch {
      return fail("Invalid JSON.", 400);
    }
    if (!input || typeof input !== "object" || Array.isArray(input))
      return fail("Invalid task.", 400);
    const result = await mutate(scope, action, taskId ?? new ObjectId(), input);
    return Response.json(
      { data: { id: result._id, version: result.version } },
      { status: method === "POST" ? 201 : 200 },
    );
  } catch (e) {
    if (e instanceof TaskError) return fail(e.message, e.status);
    return fail(
      "Tasks are temporarily unavailable. Refresh and try again.",
      503,
    );
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
