import "../auth.css";
import { requireChatGPTUser } from "../chatgpt-auth";
import { shipmondoConfig, shipmondoState } from "../../lib/shipmondo";
import { inboxAddress } from "../../lib/inbox-poll";
import { backupStatus } from "../../lib/nightly-backup";
import { googleClient } from "../../lib/google-drive";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";
const when = (ms: number | null) => (ms ? new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", dateStyle: "short", timeStyle: "short" }).format(ms) : "aldri");

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireChatGPTUser("/innstillinger");
  const sp = await searchParams;
  const top = <div className="admin-top"><h1>Innstillinger</h1><a href="/">← Tilbake til portalen</a></div>;
  if (!me.isAdmin) return <main className="admin-page">{top}<section className="admin-panel"><p>Bare administratorer kan endre innstillinger.</p></section></main>;
  const cfg = shipmondoConfig();
  const st = shipmondoState();
  const bs = backupStatus();
  const gc = googleClient();
  const h = await headers();
  const origin = `${(h.get("x-forwarded-proto") || "https").split(",")[0]}://${h.get("x-forwarded-host") || h.get("host")}`;
  return (
    <main className="admin-page">
      {top}
      {sp.ok && <p className="auth-msg ok">{sp.ok}</p>}
      {sp.feil && <p className="auth-msg err">{sp.feil}</p>}
      <section className="admin-panel" id="sikkerhetskopi">
        <h2>Sikkerhetskopi til Google Drive</h2>
        <p className="muted" style={{ marginTop: 0 }}>Hver natt mellom kl. 03 og 07 lages en kryptert kopi av hele portalen (ordre, lager, dokumenter, brukere og innstillinger) i mappen «Wovv sikkerhetskopi» i Google Drive. De 7 siste nettene og én kopi per uke i 8 uker beholdes; eldre slettes automatisk.</p>
        <p style={{ fontSize: 14 }}>
          Status: <strong>{bs.connected && bs.hasPassword ? "Aktiv" : "Ikke ferdig satt opp"}</strong>
          {bs.lastOkAt ? <> · Siste vellykkede: {when(bs.lastOkAt)} ({Math.ceil(bs.lastOkBytes / 1024)} kB)</> : null}
          {bs.lastError && (!bs.lastOkAt || (bs.lastErrorAt || 0) > bs.lastOkAt) ? <span style={{ color: "#FF8A8A" }}><br />Siste feil {when(bs.lastErrorAt)}: {bs.lastError}</span> : null}
        </p>

        <h3>1. Google-klient {gc ? "✓" : ""}</h3>
        <form method="post" action="/api/settings/backup">
          <input type="hidden" name="action" value="client" />
          <div className="grid2">
            <div><label htmlFor="g-id">Client ID</label><input id="g-id" name="client_id" defaultValue={gc?.id || ""} required autoComplete="off" /></div>
            <div><label htmlFor="g-secret">Client secret {gc ? "(la stå tom for å beholde)" : ""}</label><input id="g-secret" name="client_secret" type="password" required={!gc} autoComplete="new-password" /></div>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>Godkjent omdirigerings-URI i Google Cloud: <code>{origin}/api/backup/google/callback</code></p>
          <button className="secondary" type="submit">Lagre Google-klient</button>
        </form>

        <h3 style={{ marginTop: 22 }}>2. Google Drive {bs.connected ? "✓ tilkoblet" : ""}</h3>
        {gc ? <div className="inline">
          <a className="secondary" href="/api/backup/google/start" style={{ display: "inline-block", padding: "9px 14px", textDecoration: "none" }}>{bs.connected ? "Koble til på nytt" : "Koble til Google Drive"}</a>
          {bs.connected && <form method="post" action="/api/settings/backup"><input type="hidden" name="action" value="disconnect" /><button className="secondary" type="submit">Koble fra</button></form>}
        </div> : <p className="muted">Lagre Google-klienten først.</p>}

        <h3 style={{ marginTop: 22 }}>3. Passord for sikkerhetskopiene {bs.hasPassword ? "✓" : ""}</h3>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Kopiene krypteres med dette passordet. Skriv det ned og oppbevar det et trygt sted utenfor portalen – uten passordet kan kopiene ikke åpnes. Endrer du det, gjelder det nye passordet bare for nye kopier.</p>
        <form method="post" action="/api/settings/backup">
          <input type="hidden" name="action" value="password" />
          <div className="grid2">
            <div><label htmlFor="b-pw">{bs.hasPassword ? "Nytt passord" : "Passord"} (minst 12 tegn)</label><input id="b-pw" name="password" type="password" minLength={12} required autoComplete="new-password" /></div>
            <div><label htmlFor="b-pw2">Gjenta passord</label><input id="b-pw2" name="password2" type="password" minLength={12} required autoComplete="new-password" /></div>
          </div>
          <button className="secondary" type="submit" style={{ marginTop: 12 }}>Lagre passord</button>
        </form>

        <h3 style={{ marginTop: 22 }}>4. Varsel hvis kopien feiler</h3>
        <form method="post" action="/api/settings/backup">
          <input type="hidden" name="action" value="alert" />
          <div className="inline">
            <div><label htmlFor="b-mail">Send varsel til</label><input id="b-mail" name="email" type="email" defaultValue={bs.alertEmail} placeholder="din@epost.no" /></div>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 600 }}><input type="checkbox" name="test" /> Send testvarsel</label>
            <button className="secondary" type="submit">Lagre</button>
          </div>
        </form>

        <h3 style={{ marginTop: 22 }}>Ta kopi nå</h3>
        <form method="post" action="/api/settings/backup"><input type="hidden" name="action" value="run" /><button className="primary" type="submit" disabled={!bs.connected || !bs.hasPassword}>Ta sikkerhetskopi nå</button></form>

        <h3 style={{ marginTop: 22 }}>Åpne en kopi</h3>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Last ned en .wovvbak-fil fra Google Drive og dekrypter den her. Du får en .json-fil som kan leses inn under «Sikkerhetskopi» i portalen.</p>
        <form method="post" action="/api/settings/backup/decrypt" encType="multipart/form-data" className="inline">
          <div><label htmlFor="d-file">Fil</label><input id="d-file" name="file" type="file" accept=".wovvbak" required /></div>
          <div><label htmlFor="d-pw">Passord</label><input id="d-pw" name="password" type="password" required autoComplete="off" /></div>
          <button className="secondary" type="submit">Dekrypter</button>
        </form>
      </section>
      <section className="admin-panel">
        <h2>Shipmondo – privatordre</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Nye salgsordrer fra Wovv sin Shipmondo hentes hvert 5. minutt og legges i <a href="/">Innboks</a>. Bare ordrenummer, dato, beløp og varelinjer
          lagres, ingen kundeopplysninger. API-bruker og API-nøkkel finner dere i Shipmondo under <em>Innstillinger → API</em>.
        </p>
        {cfg && <p style={{ fontSize: 14 }}>
          Status: <strong>{cfg.enabled ? "Aktiv" : "Pauset"}</strong> · API-bruker {cfg.user} · nøkkel ••••{cfg.key.slice(-4)} · henter ordre fra {cfg.startDate.split("-").reverse().join(".")}<br />
          Sist sjekket {when(st.last_poll_at)}{st.last_error && st.last_poll_at !== st.last_ok_at ? <span style={{ color: "#FF8A8A" }}> · Feil: {st.last_error}</span> : null}
        </p>}
        <form method="post" action="/api/settings/shipmondo">
          <input type="hidden" name="action" value="save" />
          <div className="grid2">
            <div><label htmlFor="sm-user">API-bruker</label><input id="sm-user" name="user" defaultValue={cfg?.user || ""} autoComplete="off" required={!cfg} /></div>
            <div><label htmlFor="sm-key">API-nøkkel {cfg ? "(la stå tom for å beholde)" : ""}</label><input id="sm-key" name="key" type="password" autoComplete="new-password" required={!cfg} /></div>
            <div><label htmlFor="sm-start">Hent ordre opprettet fra og med</label><input id="sm-start" name="start_date" type="date" defaultValue={cfg?.startDate || "2026-12-18"} required /></div>
          </div>
          <div className="checkrow"><label><input type="checkbox" name="enabled" defaultChecked={cfg ? cfg.enabled : true} /> Hent ordre automatisk</label></div>
          <button className="primary" type="submit" style={{ marginTop: 16 }}>Test og lagre</button>
        </form>
        {cfg && <form method="post" action="/api/settings/shipmondo" style={{ marginTop: 12 }}><input type="hidden" name="action" value="remove" /><button className="secondary" type="submit">Fjern Shipmondo-koblingen</button></form>}
      </section>
      <section className="admin-panel">
        <h2>Epost – PetXL-ordre</h2>
        <p className="muted" style={{ margin: 0 }}>{inboxAddress() ? <>Eposter til <strong>{inboxAddress()}</strong> hentes hvert 2. minutt. Godkjente avsendere: {(process.env.WOVV_INBOX_ALLOWED_SENDERS || "ingen").split(/[,;\s]+/).filter(Boolean).join(", ")}.</> : "Ikke koblet til en epostkonto."}</p>
      </section>
    </main>
  );
}
