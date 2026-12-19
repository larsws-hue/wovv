import "../auth.css";
import { requireChatGPTUser } from "../chatgpt-auth";

export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireChatGPTUser("/konto");
  const sp = await searchParams;
  return (
    <main className="admin-page">
      <div className="admin-top">
        <h1>Min konto</h1>
        <a href="/">← Tilbake til portalen</a>
      </div>
      <section className="admin-panel">
        <p>Innlogget som <strong>{me.displayName}</strong> ({me.email}){me.isAdmin ? " · administrator" : ""}</p>
        <form method="post" action="/api/auth/logout"><button className="secondary" type="submit">Logg ut</button></form>
      </section>
      <section className="admin-panel">
        <h2>Totrinnsinnlogging</h2>
        <p>{me.totpEnabled ? "På ✓ – du bruker kode fra en app i tillegg til passordet." : "Av. Slå det på for bedre beskyttelse av kontoen din."}</p>
        <a className="secondary" href="/konto/totrinn" style={{ display: "inline-block", padding: "9px 14px", textDecoration: "none" }}>{me.totpEnabled ? "Administrer" : "Slå på totrinnsinnlogging"}</a>
      </section>
      <section className="admin-panel">
        <h2>Bytt passord</h2>
        {sp.ok && <p className="auth-msg ok">Passordet er endret. Andre innlogginger er logget ut.</p>}
        {sp.feil && <p className="auth-msg err">{sp.feil}</p>}
        <form method="post" action="/api/auth/account">
          <label htmlFor="current">Nåværende passord</label>
          <input id="current" name="current" type="password" required autoComplete="current-password" />
          <div className="grid2" style={{ marginTop: 12 }}>
            <div><label htmlFor="password">Nytt passord (minst 10 tegn)</label><input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" /></div>
            <div><label htmlFor="password2">Gjenta nytt passord</label><input id="password2" name="password2" type="password" required minLength={10} autoComplete="new-password" /></div>
          </div>
          <button className="primary" type="submit" style={{ marginTop: 16 }}>Lagre nytt passord</button>
        </form>
      </section>
    </main>
  );
}
