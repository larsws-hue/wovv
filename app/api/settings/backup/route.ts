import { NextRequest } from "next/server";
import { adminFrom } from "../../../../lib/admin-guard";
import { field, goTo, sameOrigin } from "../../../../lib/auth-http";
import { setSetting } from "../../../../lib/settings";
import { disconnectDrive } from "../../../../lib/google-drive";
import { runBackup } from "../../../../lib/nightly-backup";
import { sendAlert } from "../../../../lib/mailer";

export async function POST(req: NextRequest) {
  const back = (k: "ok" | "feil", m: string) => goTo(`/innstillinger?${k}=${encodeURIComponent(m)}#sikkerhetskopi`);
  if (!sameOrigin(req)) return back("feil", "Forespørselen ble avvist.");
  if (!adminFrom(req)) return goTo("/innstillinger");
  const f = await req.formData();
  const action = field(f, "action");
  if (action === "client") {
    const id = field(f, "client_id").trim(), secret = field(f, "client_secret").trim();
    if (!/\.apps\.googleusercontent\.com$/.test(id)) return back("feil", "Client ID skal slutte på .apps.googleusercontent.com.");
    setSetting("google.clientId", id);
    if (secret) setSetting("google.clientSecret", secret);
    return back("ok", "Google-klienten er lagret. Trykk «Koble til Google Drive».");
  }
  if (action === "password") {
    const pw = field(f, "password"), pw2 = field(f, "password2");
    if (pw.length < 12) return back("feil", "Passordet for sikkerhetskopien må ha minst 12 tegn.");
    if (pw !== pw2) return back("feil", "Passordene er ikke like.");
    setSetting("backup.password", pw);
    return back("ok", "Passordet for sikkerhetskopien er lagret. Skriv det ned og oppbevar det trygt – uten det kan kopiene ikke åpnes.");
  }
  if (action === "alert") {
    const email = field(f, "email").trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back("feil", "Ugyldig epostadresse.");
    setSetting("backup.alertEmail", email || null);
    if (email && f.get("test") === "on") {
      try { await sendAlert(email, "Wovv-portalen: testvarsel", "Dette er en test. Du får en slik epost hvis nattens sikkerhetskopi feiler."); }
      catch (e) { return back("feil", `Lagret, men testvarselet kunne ikke sendes: ${e instanceof Error ? e.message : ""}`); }
      return back("ok", "Lagret. Et testvarsel er sendt.");
    }
    return back("ok", email ? "Varsler sendes til " + email + "." : "Varsler er slått av.");
  }
  if (action === "run") {
    try { const r = await runBackup(); return back("ok", `Sikkerhetskopi lagret i Google Drive: ${r.name} (${Math.ceil(r.bytes / 1024)} kB).${r.deleted ? ` ${r.deleted} eldre kopi(er) ryddet bort.` : ""}`); }
    catch (e) { return back("feil", `Sikkerhetskopien feilet: ${e instanceof Error ? e.message : ""}`); }
  }
  if (action === "disconnect") { disconnectDrive(); return back("ok", "Google Drive er koblet fra. Eksisterende kopier ligger igjen i Drive."); }
  return back("feil", "Ukjent handling.");
}
