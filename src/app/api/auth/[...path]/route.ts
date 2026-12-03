import { getAuth } from "@/lib/auth/server";

type Handlers = ReturnType<ReturnType<typeof getAuth>["handler"]>;
type Ctx = { params: Promise<{ path: string[] }> };

function handler(method: keyof Handlers) {
  return (req: Request, ctx: Ctx) => getAuth().handler()[method](req, ctx);
}

export const GET = handler("GET");
export const POST = handler("POST");
export const PUT = handler("PUT");
export const PATCH = handler("PATCH");
export const DELETE = handler("DELETE");
