import { createChallenge } from "../../../../lib/server-gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let input: { address?: unknown } | null = null;
  try {
    input = (await req.json()) as { address?: unknown };
  } catch {
    return new Response(JSON.stringify({ error: "json" }), {
      status: 400,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
  return createChallenge(input?.address);
}
