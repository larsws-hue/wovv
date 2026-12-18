import "../auth.css";
import { requireChatGPTUser } from "../chatgpt-auth";
import { shipmondoConfig, shipmondoState } from "../../lib/shipmondo";
import { inboxAddress } from "../../lib/inbox-poll";

export const dynamic = "force-dynamic";
const when = (ms: number | null) => (ms ? new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", dateStyle: "short", timeStyle: "short" }).format(ms) : "aldri");

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireChatGPTUser("/innstillinger");
  const sp = await searchParams;
  const top = <div className="admin-top"><h1>Innstillinger</h1><a href="/">← Tilbake til portalen</a></div>;
  if (!me.isAdmin) return <main className="admin-page">{top}<section className="admin-panel"><p>Bare administratorer kan endre innstillinger.</p></section></main>;
  const cfg = shipmondoConfig();
  const st = shipmondoState();
  return (
    <main className="admin-page">
      {top}
      {sp.ok && <p className="auth-msg ok">{sp.ok}</p>}
      {sp.feil && <p className="auth-msg err">{sp.feil}</p>}
      <section className="admin-panel">
        <h2>Shipmondo – privatordre</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Nye salgsordrer fra Wovv sin Shipmondo hentes hvert 5. minutt og legges i <a href="/">Innboks</a>. Bare ordrenummer, dato, beløp og varelinjer
          lagres, ingen kundeopplysninger. API-bruker og API-nøkkel finner dere i Shipmondo under <em>Innstillinger → API</em>.
        </p>
        {cfg && <p style={{ fontSize: 14 }}>
          Status: <strong>{cfg.enabled ? "Aktiv" : "Pauset"}</strong> · API-bruker {cfg.user} · nøkkel ••••{cfg.key.slice(-4)} · henter ordre fra {cfg.startDate.split("-").reverse().join(".")}<br />
          Sist sjekket {when(st.last_poll_at)}{st.last_error && st.last_poll_at !== st.last_ok_at ? <span style={{ color: "#a12b2b" }}> · Feil: {st.last_error}</span> : null}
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
