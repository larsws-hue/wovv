import "../../auth.css";
import QRCode from "qrcode";
import { requireChatGPTUser } from "../../chatgpt-auth";
import { pendingTotp, remainingRecoveryCodes, takeRecoveryCodesToShow } from "../../../lib/auth-store";
import { otpauthUri } from "../../../lib/totp";

export const dynamic = "force-dynamic";

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireChatGPTUser("/konto/totrinn");
  const sp = await searchParams;
  const codes = me.totpEnabled ? takeRecoveryCodesToShow(me.userId) : null;
  const pending = !me.totpEnabled ? pendingTotp(me.userId) : null;
  const qr = pending ? await QRCode.toDataURL(otpauthUri(pending, me.email), { margin: 1, width: 220 }) : null;
  return (
    <main className="admin-page">
      <div className="admin-top">
        <h1>Totrinnsinnlogging</h1>
        {me.isAdmin && !me.totpEnabled ? <span className="muted">Påkrevd for administratorer</span> : <a href="/konto">← Min konto</a>}
      </div>
      {sp.krav && !me.totpEnabled && <p className="auth-msg err">Du er administrator, og må slå på totrinnsinnlogging før du kan fortsette. Det tar et par minutter.</p>}
      {sp.feil && <p className="auth-msg err">{sp.feil}</p>}
      {sp.av && <p className="auth-msg ok">Totrinnsinnlogging er slått av.</p>}
      {sp.brukt && <p className="auth-msg err">Du logget inn med en gjenopprettingskode. Den kan ikke brukes igjen. Du har {remainingRecoveryCodes(me.userId)} igjen – sett opp appen på nytt hvis du har mistet telefonen.</p>}

      {codes && (
        <section className="admin-panel">
          <h2>Totrinnsinnlogging er på ✓</h2>
          <p>Ta vare på disse gjenopprettingskodene, for eksempel skrevet ut eller i en passordhåndterer. Hver kode kan brukes én gang hvis du mister telefonen. <strong>De vises bare nå.</strong></p>
          <pre style={{ fontSize: 18, lineHeight: 1.8, background: "#1E1E22", padding: 16, borderRadius: 10, columns: 2 }}>{codes.join("\n")}</pre>
          <a className="primary" href="/" style={{ display: "inline-block", padding: "10px 16px", textDecoration: "none" }}>Jeg har tatt vare på kodene – gå til portalen</a>
        </section>
      )}

      {!me.totpEnabled && !pending && (
        <section className="admin-panel">
          <h2>Slå på totrinnsinnlogging</h2>
          <p>Når du logger inn, må du i tillegg til passordet skrive en kode fra en app på telefonen, for eksempel Google Authenticator, Microsoft Authenticator eller passordhåndtereren din. Da kommer ingen inn selv om passordet skulle lekke.</p>
          <form method="post" action="/api/auth/totp"><input type="hidden" name="action" value="start" /><button className="primary" type="submit">Start oppsett</button></form>
        </section>
      )}

      {pending && qr && (
        <section className="admin-panel">
          <h2>1. Skann koden med appen</h2>
          <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR-kode for autentiseringsappen" width={220} height={220} />
            <div style={{ maxWidth: 420 }}>
              <p>Åpne autentiseringsappen, velg «Legg til konto» og skann QR-koden.</p>
              <p className="muted">Kan du ikke skanne? Skriv inn denne nøkkelen manuelt:<br /><code style={{ fontSize: 15, wordBreak: "break-all" }}>{pending.replace(/(.{4})/g, "$1 ").trim()}</code></p>
            </div>
          </div>
          <h2 style={{ marginTop: 20 }}>2. Skriv inn koden appen viser</h2>
          <form method="post" action="/api/auth/totp" className="inline">
            <input type="hidden" name="action" value="enable" />
            <div><label htmlFor="code">6-sifret kode</label><input id="code" name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9 ]{6,7}" /></div>
            <button className="primary" type="submit">Slå på</button>
          </form>
        </section>
      )}

      {me.totpEnabled && !codes && (
        <section className="admin-panel">
          <h2>Totrinnsinnlogging er på ✓</h2>
          <p className="muted">Du har {remainingRecoveryCodes(me.userId)} ubrukte gjenopprettingskoder.</p>
          <h3>Ny telefon eller nye gjenopprettingskoder</h3>
          <form method="post" action="/api/auth/totp" className="inline">
            <input type="hidden" name="action" value="renew" />
            <div><label>Kode fra appen nå</label><input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={11} /></div>
            <button className="secondary" type="submit">Sett opp på nytt</button>
          </form>
          {!me.isAdmin && <>
            <h3 style={{ marginTop: 20 }}>Slå av</h3>
            <form method="post" action="/api/auth/totp" className="inline">
              <input type="hidden" name="action" value="disable" />
              <div><label>Passord</label><input name="password" type="password" required autoComplete="current-password" /></div>
              <div><label>Kode fra appen</label><input name="code" required inputMode="numeric" maxLength={11} /></div>
              <button className="secondary" type="submit">Slå av totrinnsinnlogging</button>
            </form>
          </>}
        </section>
      )}
    </main>
  );
}
