import "../../auth.css";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { safeRelativeReturnPath } from "../../chatgpt-auth";
import { challengeUser } from "../../../lib/auth-store";

export const dynamic = "force-dynamic";

export default async function CodePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const returnTo = safeRelativeReturnPath(sp.return_to);
  if (!challengeUser((await cookies()).get("wovv_2fa")?.value)) redirect(`/login?return_to=${encodeURIComponent(returnTo)}&feil=utlopt`);
  return (
    <main className="auth-wrap">
      <div className="auth-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/wovv-logo.svg" alt="Wovv" className="auth-logo" />
        <h1>Bekreft innlogging</h1>
        <p className="lead">Skriv inn den 6-sifrede koden fra autentiseringsappen. Har du mistet telefonen, kan du bruke en gjenopprettingskode.</p>
        {sp.feil && <p className="auth-msg err">Koden stemmer ikke. Prøv igjen.</p>}
        <form method="post" action="/api/auth/verify">
          <input type="hidden" name="return_to" value={returnTo} />
          <label htmlFor="code">Kode</label>
          <input id="code" name="code" required autoFocus autoComplete="one-time-code" inputMode="numeric" maxLength={20} />
          <button className="primary" type="submit">Bekreft</button>
        </form>
        <p className="lead" style={{ marginTop: 16, marginBottom: 0 }}><a href="/login">Avbryt</a></p>
      </div>
    </main>
  );
}
