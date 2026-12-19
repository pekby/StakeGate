import { verifyChallenge } from "../../../../lib/server-gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let input: { challengeId?: unknown; signature?: unknown } | null = null;
  try {
    input = (await req.json()) as {
      challengeId?: unknown;
      signature?: unknown;
    };
  } catch {
    return new Response(JSON.stringify({ error: "json" }), {
      status: 400,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
  return verifyChallenge(input?.challengeId, input?.signature);
}
