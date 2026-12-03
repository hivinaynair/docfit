import { json, withUser } from "@/lib/server/http";
import { me } from "@/lib/server/projects/state";

export const GET = withUser(async (_req, { user }) => json(me(user)));
