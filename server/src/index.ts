import { routePartykitRequest } from "partyserver";
import { isValidRoomName } from "./limits";
import { RevenantRoom } from "./room";

export { RevenantRoom };

interface Env {
  RevenantRoom: DurableObjectNamespace<RevenantRoom>;
  MAX_MESSAGE_BYTES?: string;
}

/** Room name is the last path segment: /parties/<party>/<room>. */
export function roomNameOf(url: string): string {
  const segments = new URL(url).pathname.split("/").filter(Boolean);
  return decodeURIComponent(segments[segments.length - 1] ?? "");
}

/** Returns a 400 response for an invalid room name, otherwise nothing. */
export function rejectInvalidRoom(req: Request): Response | undefined {
  let name: string;
  try {
    name = roomNameOf(req.url);
  } catch {
    return new Response("Invalid room name", { status: 400 });
  }
  if (!isValidRoomName(name)) {
    return new Response("Invalid room name", { status: 400 });
  }
  return undefined;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const response = await routePartykitRequest(request, env as never, {
      onBeforeConnect: rejectInvalidRoom,
      onBeforeRequest: rejectInvalidRoom,
    });
    return response ?? new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
