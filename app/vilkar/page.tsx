import "../legal.css";

export const metadata = { title: "Vilkår for bruk – Wovv-portalen" };

export default function TermsPage() {
  return (
    <main className="legal">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/wovv-logo.svg" alt="Wovv" />
      <h1>Vilkår for bruk</h1>
      <p className="muted">Wovv-portalen · wovv.soelandnet.com · Sist oppdatert 19. desember 2026</p>
      <h2>Hvem kan bruke portalen</h2>
      <p>Portalen er et internt verktøy for Wovv AS og Trine Hundeartikler AS. Bare personer som har fått en brukerkonto av en administrator har tilgang.</p>
      <h2>Brukerkontoer</h2>
      <p>Hver bruker er ansvarlig for å holde passord og kode for totrinnsinnlogging hemmelig, og skal ikke dele kontoen med andre. Mistanke om misbruk skal meldes til en administrator straks.</p>
      <h2>Bruk</h2>
      <p>Portalen skal bare brukes til ordrebehandling, lagerstyring og fakturagrunnlag i samarbeidet mellom selskapene. Opplysningene i portalen er konfidensielle.</p>
      <h2>Tilgjengelighet</h2>
      <p>Portalen leveres som den er. Vi tar sikkerhetskopi jevnlig, men kan ikke garantere at tjenesten alltid er tilgjengelig.</p>
      <h2>Kontakt</h2>
      <p><a href="mailto:ordre@soelandnet.com">ordre@soelandnet.com</a></p>
      <p className="muted" style={{ marginTop: 32 }}><a href="/personvern">Personvernerklæring</a> · <a href="/login">Logg inn</a></p>
    </main>
  );
}
