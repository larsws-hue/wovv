import "../auth.css";
import { redirect } from "next/navigation";
import { getChatGPTUser, safeRelativeReturnPath } from "../chatgpt-auth";
import { countUsers } from "../../lib/auth-store";

export const dynamic = "force-dynamic";

const errors: Record<string, string> = {
  feil: "Feil brukernavn eller passord.",
  sperret: "For mange mislykkede forsøk. Vent 15 minutter og prøv igjen.",
  kode: "Oppsettkoden er feil.",
  ulike: "Passordene er ikke like.",
  ugyldig: "Forespørselen ble avvist. Prøv igjen.",
  utlopt: "Innloggingen utløp eller ble avbrutt. Logg inn på nytt.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const returnTo = safeRelativeReturnPath(sp.return_to);
  if (await getChatGPTUser()) redirect(returnTo);
  const firstRun = countUsers() === 0;
  const error = sp.melding || (sp.feil ? errors[sp.feil] : undefined);
  return (
    <main className="auth-wrap">
      <div className="auth-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/wovv-logo.svg" alt="Wovv" className="auth-logo" />
        {firstRun ? (
          <>
            <h1>Opprett administrator</h1>
            <p className="lead">Første gangs oppsett. Skriv inn oppsettkoden og lag din egen administratorbruker.</p>
            {error && <p className="auth-msg err">{error}</p>}
            <form method="post" action="/api/auth/setup">
              <label htmlFor="setup_code">Oppsettkode</label>
              <input id="setup_code" name="setup_code" required autoComplete="off" />
              <label htmlFor="display_name">Navn</label>
              <input id="display_name" name="display_name" required autoComplete="name" />
              <label htmlFor="username">Brukernavn eller e-post</label>
              <input id="username" name="username" required autoComplete="username" />
              <label htmlFor="password">Passord (minst 10 tegn)</label>
              <input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" />
              <label htmlFor="password2">Gjenta passord</label>
              <input id="password2" name="password2" type="password" required minLength={10} autoComplete="new-password" />
              <button className="primary" type="submit">Opprett og logg inn</button>
            </form>
          </>
        ) : (
          <>
            <h1>Logg inn</h1>
            <p className="lead">Wovv · Samarbeidsportal</p>
            {sp.utlogget && <p className="auth-msg ok">Du er logget ut.</p>}
            {error && <p className="auth-msg err">{error}</p>}
            <form method="post" action="/api/auth/login">
              <input type="hidden" name="return_to" value={returnTo} />
              <label htmlFor="username">Brukernavn</label>
              <input id="username" name="username" required autoComplete="username" autoFocus />
              <label htmlFor="password">Passord</label>
              <input id="password" name="password" type="password" required autoComplete="current-password" />
              <button className="primary" type="submit">Logg inn</button>
            </form>
          </>
        )}
        <p className="lead" style={{ marginTop: 18, marginBottom: 0, fontSize: 12 }}><a href="/personvern">Personvern</a> · <a href="/vilkar">Vilkår</a></p>
      </div>
    </main>
  );
}
