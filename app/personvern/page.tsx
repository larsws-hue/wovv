import "../legal.css";

export const metadata = { title: "Personvernerklæring – Wovv-portalen" };

export default function PrivacyPage() {
  return (
    <main className="legal">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/wovv-logo.svg" alt="Wovv" />
      <h1>Personvernerklæring</h1>
      <p className="muted">Wovv-portalen · wovv.soelandnet.com · Sist oppdatert 19. desember 2026</p>

      <h2>Hva portalen er</h2>
      <p>Wovv-portalen er et internt arbeidsverktøy for ordre, lager og fakturagrunnlag i samarbeidet mellom Wovv AS og Trine Hundeartikler AS. Portalen er ikke åpen for publikum. Bare personer som har fått en brukerkonto av en administrator kan logge inn.</p>

      <h2>Hvilke opplysninger vi behandler</h2>
      <ul>
        <li><strong>Brukerkontoer:</strong> navn, brukernavn eller epostadresse, passord (lagret som en kryptografisk hash, aldri i klartekst), innstillinger for totrinnsinnlogging og tidspunkt for innlogging.</li>
        <li><strong>Ordre og lager:</strong> ordrenummer, datoer, varer, antall, beløp og status. For bedriftskunder lagres firmanavn og kontaktopplysninger som er nødvendige for leveranse og fakturering.</li>
        <li><strong>Privatordre:</strong> bare ordrenummer, dato, totalbeløp og varelinjer. Navn, adresse og andre opplysninger om privatkunder lagres ikke i portalen.</li>
        <li><strong>Epost med ordre:</strong> eposter med ordrevedlegg som sendes til portalens innboks fra godkjente avsendere. Avsender, emne, tidspunkt og PDF-vedlegg lagres.</li>
      </ul>

      <h2>Formål og grunnlag</h2>
      <p>Opplysningene brukes bare til å behandle ordre, holde oversikt over lager og beregne fakturagrunnlag mellom selskapene. Grunnlaget er avtalen mellom partene og selskapenes berettigede interesse i å drive virksomheten (personvernforordningen artikkel 6 nr. 1 bokstav b og f).</p>

      <h2>Tjenester vi bruker</h2>
      <ul>
        <li><strong>Hostinger</strong> drifter serveren og epostkontoen.</li>
        <li><strong>Shipmondo</strong> leverer ordredata for privatordre via API.</li>
        <li><strong>Google Drive</strong> brukes bare til å lagre krypterte sikkerhetskopier av portalen. Portalen ber om tilgangen «drive.file», som betyr at den bare kan se og endre filer den selv har laget, i mappen «Wovv sikkerhetskopi». Den har ikke tilgang til andre filer i Google Drive. Sikkerhetskopiene krypteres før de lastes opp, med et passord som bare administratoren kjenner.</li>
      </ul>
      <p>Opplysninger selges eller deles ikke med andre, og brukes ikke til markedsføring eller annonsering.</p>

      <h2>Bruk av Google-data</h2>
      <p>Wovv-portalens bruk av informasjon mottatt fra Google API-er følger <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, inkludert kravene om begrenset bruk (Limited Use). Tilgangen brukes kun til å lagre og rydde i portalens egne sikkerhetskopier, og kan trekkes tilbake når som helst under Innstillinger i portalen eller på <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>.</p>

      <h2>Lagringstid og sikkerhet</h2>
      <p>Ordre- og lagerdata lagres så lenge samarbeidet varer, og så lenge regnskapsregler krever. Sikkerhetskopier slettes automatisk etter åtte uker. Portalen bruker kryptert forbindelse (https), totrinnsinnlogging for administratorer og krypterte sikkerhetskopier.</p>

      <h2>Dine rettigheter og kontakt</h2>
      <p>Du kan be om innsyn i, retting av eller sletting av opplysninger om deg. Kontakt oss på <a href="mailto:ordre@soelandnet.com">ordre@soelandnet.com</a>. Du kan også klage til <a href="https://www.datatilsynet.no" target="_blank" rel="noreferrer">Datatilsynet</a>.</p>

      <p className="muted" style={{ marginTop: 32 }}><a href="/vilkar">Vilkår for bruk</a> · <a href="/login">Logg inn</a></p>
    </main>
  );
}
