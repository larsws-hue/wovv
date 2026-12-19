import "../auth.css";
import { requireChatGPTUser } from "../chatgpt-auth";
import { listUsers } from "../../lib/auth-store";

export const dynamic = "force-dynamic";

const oks: Record<string, string> = { opprettet: "Brukeren er opprettet.", passord: "Passordet er satt.", lagret: "Endringene er lagret.", totrinn: "Totrinnsinnloggingen er nullstilt. Brukeren må sette den opp på nytt ved neste innlogging (påkrevd for administratorer)." };

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireChatGPTUser("/brukere");
  const sp = await searchParams;
  if (!me.isAdmin)
    return (
      <main className="admin-page">
        <div className="admin-top"><h1>Brukere</h1><a href="/">← Tilbake til portalen</a></div>
        <section className="admin-panel"><p>Bare administratorer kan administrere brukere.</p></section>
      </main>
    );
  const users = listUsers();
  return (
    <main className="admin-page">
      <div className="admin-top">
        <h1>Brukere</h1>
        <a href="/">← Tilbake til portalen</a>
      </div>
      {sp.ok && oks[sp.ok] && <p className="auth-msg ok">{oks[sp.ok]}</p>}
      {sp.feil && <p className="auth-msg err">{sp.feil}</p>}

      <section className="admin-panel">
        <h2>Ny bruker</h2>
        <form method="post" action="/api/auth/users">
          <input type="hidden" name="action" value="create" />
          <div className="grid2">
            <div><label htmlFor="n-name">Navn</label><input id="n-name" name="display_name" required /></div>
            <div><label htmlFor="n-user">Brukernavn eller e-post</label><input id="n-user" name="username" required autoComplete="off" /></div>
            <div><label htmlFor="n-pw">Passord (minst 10 tegn)</label><input id="n-pw" name="password" type="password" required minLength={10} autoComplete="new-password" /></div>
            <div><label htmlFor="n-pw2">Gjenta passord</label><input id="n-pw2" name="password2" type="password" required minLength={10} autoComplete="new-password" /></div>
          </div>
          <div className="checkrow"><label><input type="checkbox" name="is_admin" /> Administrator (kan styre brukere)</label></div>
          <button className="primary" type="submit" style={{ marginTop: 16 }}>Opprett bruker</button>
        </form>
      </section>

      <section className="admin-panel">
        <h2>Alle brukere ({users.length})</h2>
        {users.map((u) => (
          <div className="user-row" key={u.id}>
            <div className="user-head">
              <div>
                <strong>{u.display_name}</strong>
                {u.is_admin ? <span className="badge">ADMIN</span> : null}
                {!u.active ? <span className="badge off">DEAKTIVERT</span> : null}
                {u.id === me.userId ? <span className="badge">DEG</span> : null}
                {u.totp_enabled ? <span className="badge">TOTRINN ✓</span> : <span className="badge off">UTEN TOTRINN</span>}
                <br /><small>{u.username}</small>
              </div>
            </div>
            <form method="post" action="/api/auth/users" className="inline">
              <input type="hidden" name="action" value="update" />
              <input type="hidden" name="id" value={u.id} />
              <div><label>Navn</label><input name="display_name" defaultValue={u.display_name} required /></div>
              <div className="checkrow" style={{ marginTop: 0 }}>
                <label><input type="checkbox" name="is_admin" defaultChecked={!!u.is_admin} /> Admin</label>
                <label><input type="checkbox" name="active" defaultChecked={!!u.active} /> Aktiv</label>
              </div>
              <button className="secondary" type="submit">Lagre</button>
            </form>
            <form method="post" action="/api/auth/users" className="inline">
              <input type="hidden" name="action" value="password" />
              <input type="hidden" name="id" value={u.id} />
              <div><label>Nytt passord</label><input name="password" type="password" minLength={10} required autoComplete="new-password" /></div>
              <button className="secondary" type="submit">Sett passord</button>
            </form>
            {u.totp_enabled && u.id !== me.userId ? <form method="post" action="/api/auth/users"><input type="hidden" name="action" value="reset2fa" /><input type="hidden" name="id" value={u.id} /><button className="secondary" type="submit">Nullstill totrinnsinnlogging (mistet telefon)</button></form> : null}
          </div>
        ))}
      </section>
    </main>
  );
}
