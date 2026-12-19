import { handleProtected } from "../../../lib/server-gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handleProtected(req, "profile", 2);
}
