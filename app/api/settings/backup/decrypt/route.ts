import { NextRequest, NextResponse } from "next/server";
import { adminFrom } from "../../../../../lib/admin-guard";
import { goTo, sameOrigin } from "../../../../../lib/auth-http";
import { decryptBackup } from "../../../../../lib/backup-crypto";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req) || !adminFrom(req)) return NextResponse.json({ error: "Ikke tilgang." }, { status: 403 });
  const f = await req.formData();
  const file = f.get("file"), password = String(f.get("password") || "");
  const fail = (m: string) => goTo(`/innstillinger?feil=${encodeURIComponent(m)}#sikkerhetskopi`);
  if (!(file instanceof File) || !file.size) return fail("Velg en .wovvbak-fil.");
  if (file.size > 500 * 1024 * 1024) return fail("Filen er for stor.");
  try {
    const content = JSON.parse(decryptBackup(Buffer.from(await file.arrayBuffer()), password).toString("utf8"));
    const name = file.name.replace(/\.wovvbak$/i, "") + ".json";
    return new Response(JSON.stringify(content.bundle), { headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${name.replace(/[^\w.-]/g, "_")}"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Kunne ikke dekryptere.");
  }
}
