<script lang="ts">
/** The German privacy policy — the legally binding version. The translations mirror it section by section. */
import { localizeHref } from '#lib/i18n/index.ts';
import { type PolicyFacts, reviewedOn } from './policy-facts.ts';

let { operator, cookieNames, retention }: PolicyFacts = $props();

const REVIEWED_ON = reviewedOn('de-DE');

const cookies = $derived([
	{
		name: cookieNames.consent,
		purpose: 'Speichert Ihre Auswahl im Cookie-Banner.',
		duration: `${cookieNames.consentDays} Tage`,
		basis: 'technisch notwendig, § 25 Abs. 2 TDDDG',
	},
	{
		name: cookieNames.session,
		purpose: 'Ordnet die Seitenaufrufe eines Besuchs einander zu.',
		duration: '30 Minuten, verlängert bei Aktivität',
		basis: 'Einwilligung, § 25 Abs. 1 TDDDG',
	},
	{
		name: 'better-auth.session_token',
		purpose: 'Hält Sie nach der Anmeldung angemeldet.',
		duration: 'bis Abmeldung oder Ablauf der Sitzung',
		basis: 'technisch notwendig, § 25 Abs. 2 TDDDG',
	},
	{
		name: 'discord_oauth_state',
		purpose: 'Schützt die Verknüpfung eines Discord-Kontos für Benachrichtigungen vor Fälschung.',
		duration: '10 Minuten',
		basis: 'technisch notwendig, § 25 Abs. 2 TDDDG',
	},
	{
		name: 'v10r_xd_session',
		purpose:
			'Hält diesen Browser bei einem Demo-Konto für die geräteübergreifende Anmeldung angemeldet, das Sie auf der Showcase-Seite gestartet haben (eine getrennte Demo, nie Ihr Konto hier; gespeichert werden Browser- und Systemname jeder Demo-Sitzung, keine IP-Adresse).',
		duration: 'bis zu 2 Stunden, bis zur Abmeldung von der Demo oder zum Widerruf der Sitzung',
		basis: 'vom Nutzer ausdrücklich gewünscht, § 25 Abs. 2 TDDDG',
	},
	{
		name: 'v10r_xd_receiver',
		purpose:
			'Bindet einen gescannten QR-Code der geräteübergreifenden Anmeldung an das Telefon, das ihn gescannt hat, bis Sie bestätigen oder ablehnen.',
		duration: '3 Minuten',
		basis: 'vom Nutzer ausdrücklich gewünscht, § 25 Abs. 2 TDDDG',
	},
	{
		name: 'theme, PARAGLIDE_LOCALE, v10r_style, sidebar-width',
		purpose: 'Merken Farbschema, Sprache, Darstellungsstil und Seitenleistenbreite.',
		duration: 'bis zu 1 Jahr',
		basis: 'vom Nutzer ausdrücklich gewünscht, § 25 Abs. 2 TDDDG',
	},
	{
		name: 'v10r:voice-input',
		purpose:
			'Spracheingabe: die Sprache, die Sie sprechen, und wo Ihre Stimme nach Ihrer Wahl in Text umgewandelt wird, einschließlich Ihrer Zustimmung zu einem Online-Dienst. Weder Ton noch Text wird hier gespeichert.',
		duration: 'bis Sie die Zustimmung widerrufen, neu wählen oder die Websitedaten löschen',
		basis: 'vom Nutzer ausdrücklich gewünscht, § 25 Abs. 2 TDDDG',
	},
	{
		name: 'desk-mode, desk-local',
		purpose:
			'Desk auf diesem Gerät: öffnet ihn wieder im selben Modus und mit derselben Anordnung der Panels. Projektnamen, Dateinamen und Texte werden hier nicht gespeichert.',
		duration: 'der Modus, bis Sie zurückwechseln; die Anordnung, bis Sie die Websitedaten löschen',
		basis: 'vom Nutzer ausdrücklich gewünscht, § 25 Abs. 2 TDDDG',
	},
	{
		name: 'workspace-remote-runs',
		purpose:
			'Merkt sich, dass dieser Browser für Arbeiten an Dokumenten dieses Geräts einen Dienst anbieten darf und Sie jedes Mal fragt. Solange alles auf diesem Gerät bleibt, wird nichts gespeichert.',
		duration: 'bis Sie zurückwechseln oder die Websitedaten löschen',
		basis: 'vom Nutzer ausdrücklich gewünscht, § 25 Abs. 2 TDDDG',
	},
	{
		name: 'portable-workspace',
		purpose:
			'Verweis auf einen Ordner Ihres Geräts, den sich dieser Browser auf Ihren Wunsch merkt: der Ordner mit seinem Namen, die Kennung des Arbeitsbereichs, das Datum der letzten Öffnung und das Ihrer letzten vollständigen Sicherungsdatei. Ihre Dokumente bleiben in diesem Ordner und werden nicht an uns gesendet.',
		duration: 'bis Sie „Vergessen“ wählen, sich abmelden oder die Websitedaten löschen',
		basis: 'vom Nutzer ausdrücklich gewünscht, § 25 Abs. 2 TDDDG',
	},
	{
		name: 'offline-desk',
		purpose:
			'Programmdateien, mit denen sich der Desk auf diesem Gerät ohne Verbindung öffnet; gespeichert auf Ihren Wunsch und mit jeder Version dieser Website erneuert. Ihre Dokumente, Namen und Kontodaten sind nicht darin.',
		duration: 'bis Sie sich abmelden oder die Websitedaten löschen',
		basis: 'vom Nutzer ausdrücklich gewünscht, § 25 Abs. 2 TDDDG',
	},
]);

const recipients = [
	{ name: 'Vercel Inc., USA', role: 'Hosting der Website, Server-Logs, Web Analytics (nur nach Einwilligung)' },
	{ name: 'Neon Inc., USA', role: 'Datenbank (Konten, Statistik, Feedback, KI-Verläufe)' },
	{ name: 'Upstash Inc., USA', role: 'Zwischenspeicher und Missbrauchsschutz (Ratenbegrenzung)' },
	{
		name: 'Cloudflare Inc., USA',
		role: 'Dateispeicher (R2) für Dateien angemeldeter Nutzer; Umwandlung von Aufnahmen in Text (Workers AI), nur nach Ihrer Zustimmung',
	},
	{ name: 'Neo4j Inc., USA', role: 'Graphdatenbank (Aura) für Showcase-Daten' },
	{
		name: 'Resend Inc., USA',
		role: 'Versand von E-Mails (Anmeldecodes, Sicherheitshinweise, von Ihnen eingeschaltete Zusammenfassungen)',
	},
	{
		name: 'Discord Inc., USA; Telegram FZ-LLC, VAE',
		role: 'Anmeldung und Zustellung von Benachrichtigungen, nur wenn Sie das wählen',
	},
	{ name: 'Groq Inc., OpenAI LLC, Google LLC (alle USA)', role: 'Verarbeitung von KI-Anfragen' },
	{
		name: 'Render Services Inc., USA (Server in Frankfurt)',
		role: 'Betrieb eines Beispieldienstes; erhält keine Nutzerdaten',
	},
];
</script>

<section>
	<h2>1. Verantwortlicher</h2>
	<address>
		{operator.name}<br />
		{operator.street}<br />
		{operator.postalCode} {operator.city}<br />
		{operator.country}<br />
		E-Mail: <a href="mailto:{operator.email}">{operator.email}</a>
	</address>
	<p>
		v10r.dev wird von einer Privatperson ohne kommerzielle Absicht betrieben. Ein
		Datenschutzbeauftragter ist nicht bestellt und gesetzlich nicht vorgeschrieben.
	</p>
</section>

<section>
	<h2>2. Das Wichtigste vorab</h2>
	<p>
		Es gibt keine Werbung, kein Tracking durch Dritte vor Ihrer Einwilligung und kein
		Fingerprinting. Ohne Ihre Einwilligung werden Seitenaufrufe nur gezählt, ohne jede Kennung, und
		unsere Skripte senden nichts für Statistik. Die Statistik speichert nie IP-Adressen; die
		Datenbank enthält eine nur bei einer angemeldeten Sitzung (Abschnitt 7). Ein Konto ist
		freiwillig und keine Einwilligung; die öffentlichen Seiten funktionieren ohne Anmeldung. Wie
		die hier beschriebene Verarbeitung technisch umgesetzt ist, zeigt der
		<a href={localizeHref('/showcases/privacy')}>Privacy-Showcase</a>.
	</p>
</section>

<section>
	<h2>3. Hosting und Server-Logs</h2>
	<p>
		Die Website wird bei Vercel Inc. gehostet. Bei jedem Aufruf verarbeitet Vercel technisch
		notwendige Verbindungsdaten (IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browserkennung),
		um die Seite auszuliefern und den Betrieb abzusichern.
	</p>
	<p class="basis">Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (sicherer und stabiler Betrieb).</p>
</section>

<section>
	<h2>4. Besuchsstatistik ohne Einwilligung</h2>
	<p>
		Ohne Ihre Einwilligung wird kein Datensatz je Seitenaufruf gespeichert und keine Kennung
		gebildet. Rendert der Server eine Seite, erhöht er nur einen Tageszähler je Seite und Land; der
		Zähler enthält keine IP-Adresse, keine Browserkennung und keine sonstige Kennung. Seiten, die
		als fertige Dateien ausgeliefert werden, werden ohne Einwilligung gar nicht gezählt.
	</p>
	<p>
		Aufrufe gerenderter Seiten durch Suchmaschinen, andere Bots und automatisierte Programme werden
		getrennt gezählt, nach Art des Bots, Seite und Antwortstatus, nach kurzer Zwischenspeicherung
		(Upstash). Die IP-Adresse wird nur in diesem Moment verwendet, um zu prüfen, ob eine Anfrage
		aus einem vom Bot-Betreiber veröffentlichten Adressbereich kommt, und nicht gespeichert.
	</p>
	<p class="basis">
		Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (Kenntnis, welche Seiten genutzt werden; Erkennen
		automatisierter Zugriffe). Speicherdauer: Seitenzähler {retention.pageRequestCounts} Tage,
		Bot-Zählungen {retention.botHits} Tage.
	</p>
</section>

<section>
	<h2>5. Analyse mit Einwilligung</h2>
	<p>
		Nur wenn Sie im Cookie-Banner der Analyse zustimmen, sendet ein Skript auf unseren Seiten
		Statistikdaten, und nur dann wird je Seitenaufruf ein Datensatz gespeichert: eine
		pseudonyme Kennung (Hash aus IP-Adresse und Browserkennung mit einem Schlüssel, der jeden Tag
		(UTC) wechselt und danach gelöscht wird; die IP-Adresse selbst wird nicht gespeichert, und
		Aufrufe verschiedener Tage werden nicht verknüpft), der Pfad ohne
		Parameter, der Zeitpunkt, das Land, eine grobe Netzklasse (z. B. Rechenzentrum), Gerätetyp,
		Browser, die Herkunftsseite (nur die Domain) und ein Sitzungs-Cookie, das die Seitenaufrufe
		eines Besuchs verknüpft. Zusätzlich werden Ladezeiten (Web Vitals, mit dem betroffenen
		Seitenelement), die aktive Verweildauer, die Scrolltiefe, wiederholte oder wirkungslose Klicks,
		Fehlermeldungen und der Name eines ohne Absenden verlassenen Formularfelds (nie sein Inhalt)
		erfasst. Außerdem wird dann Vercel Web Analytics geladen, das Seitenadressen und grobe
		Standortdaten an Vercel übermittelt und keine Cookies setzt.
	</p>
	<p>
		Ihre Entscheidung wird mit Zeitpunkt und gewählter Einstellung protokolliert, ohne Kennung Ihrer
		Verbindung, damit die Einwilligung nachweisbar ist (Art. 7 Abs. 1 DSGVO). Sie können sie jederzeit über „Cookie preferences“ in der Fußzeile widerrufen;
		die Erfassung endet dann, noch nicht gesendete Ereignisse werden verworfen und das
		Sitzungs-Cookie wird mit der nächsten Anfrage gelöscht.
	</p>
	<p class="basis">
		Rechtsgrundlage: Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG. Speicherdauer: Besuchsdaten
		{retention.events} Tage, danach bleiben nur Tagessummen ohne Personenbezug;
		Einwilligungsnachweise {retention.consent} Tage.
	</p>
</section>

<section>
	<h2>6. Cookies und lokale Speicherung</h2>
	<div class="table-wrap">
		<table>
			<thead>
				<tr>
					<th>Name</th>
					<th>Zweck</th>
					<th>Dauer</th>
					<th>Grundlage</th>
				</tr>
			</thead>
			<tbody>
				{#each cookies as cookie}
					<tr>
						<td><code>{cookie.name}</code></td>
						<td>{cookie.purpose}</td>
						<td>{cookie.duration}</td>
						<td>{cookie.basis}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section>
	<h2>7. Benutzerkonto</h2>
	<p>
		Wenn Sie ein Konto anlegen, werden Ihre E-Mail-Adresse, falls uns eine vorliegt, ein Passwort-Hash (nie das Passwort
		selbst), Ihre Sitzungen (mit IP-Adresse und Browserkennung) und ein Protokoll sicherheitsrelevanter Ereignisse (Anmeldung,
		Abmeldung, Passwortänderung) gespeichert. Bei Anmeldung über Google, GitHub, Discord oder Telegram oder
		beim Verknüpfen eines solchen Kontos findet die Anmeldung auf der eigenen Seite des Anbieters nach dessen
		Datenschutzerklärung statt, und der Anbieter erfährt, dass Sie sich hier anmelden. Wir erhalten von ihm Ihre
		Kontokennung und Ihren Namen; von Google und GitHub außerdem Ihre E-Mail-Adresse und die Adresse Ihres
		Profilbilds, von Discord Ihre E-Mail-Adresse nur, wenn Sie sie dort bestätigt haben, von Telegram nie eine
		Adresse. Erhalten wir keine E-Mail-Adresse, speichern wir stattdessen einen erfundenen Platzhalter, der keine
		Post empfangen kann, und Sie bekommen nie eine E-Mail von uns. Anmeldetoken von Google, GitHub und Discord werden
		verschlüsselt gespeichert, die von Telegram gar nicht. Erstellen
		Sie Wiederherstellungscodes, speichern wir von jedem unbenutzten Code nur einen Schlüssel-Hash. Verknüpfen Sie für
		Benachrichtigungen ein Discord- oder Telegram-Konto, speichern wir dessen Kennung und wann dort zuerst eine Nachricht angenommen wurde. Blenden Sie die Kontoeinrichtung aus, speichern wir den Zeitpunkt. Anmeldecodes,
		Sicherheitshinweise und, nur wenn Sie sie einschalten, Zusammenfassungen Ihrer Benachrichtigungen werden per E-Mail
		über Resend versendet. Sicherheitshinweise, etwa zu einem neuen Passkey oder einem entfernten Kanal, gehen auch an
		jeden Kanal, den Sie verknüpft haben. Inhalte, die Sie im Konto anlegen, bleiben gespeichert, bis Sie
		sie oder das Konto löschen. Nur mit Einwilligung in die Analyse (Abschnitt 5) werden die
		aufgerufenen Konto- und Desk-Seiten und die dort ausgeführten Befehle unter Ihrem Konto als
		Nutzungsstatistik erfasst.
	</p>
	<p>
		Wenn Sie in einem Tribe mitmachen, der Gemeinschaft auf einer Pattern-Seite, speichern wir, was Sie schreiben, Ihre
		Sterne und Kritiken, wo Sie beigetreten sind und was Sie verfolgen, Ihre Meldungen und Ihre Widersprüche. Beiträge
		und Kritiken sind unter Ihrem Namen öffentlich, außer sie wurden ausgeblendet oder entfernt. Wen Sie gemeldet
		haben, erfahren nur die Administratoren. Sie können einen Beitrag löschen, eine Bewertung zurückziehen und
		jederzeit austreten. Mit dem Konto wird all das gelöscht; eine Meldung bleibt ohne Ihren Namen und Ihre Notiz offen.
	</p>
	<p class="basis">
		Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung des Kontos), für das
		Sicherheitsprotokoll Art. 6 Abs. 1 lit. f DSGVO, für die Nutzungsstatistik Art. 6 Abs. 1 lit. a
		DSGVO. Nutzungsstatistik im Konto:
		{retention.userEvents} Tage. Mit der Löschung des Kontos werden die zugehörigen Daten entfernt.
	</p>
</section>

<section>
	<h2>8. Feedback-Formular</h2>
	<p>
		Wenn Sie das Feedback-Formular absenden, werden Kategorie, Betreff, Nachricht, optional eine
		Bewertung und eine E-Mail-Adresse für Rückfragen gespeichert. Nur wenn Sie „Technischen Kontext
		mitsenden" anhaken, werden zusätzlich Seite und Bereich, von denen Sie kamen, die App-Version, eine
		Fehlerreferenz und (mit Analytics-Einwilligung) Ihr Seitenverlauf bei diesem Besuch gespeichert.
		Angemeldet gesendetes Feedback ist mit Ihrem Konto verknüpft, erscheint unter „Mein Feedback", ist im
		Datenexport enthalten und wird mit Ihrem Konto gelöscht; hat die Arbeit daran bereits begonnen, werden
		nur Ihr Text und Ihre Kontaktdaten gelöscht und der nicht personenbezogene Entwicklungsstand bleibt.
		Ansonsten bleibt die Nachricht gespeichert, bis Sie ihre Löschung verlangen oder bis wir sie schließen
		und altes geschlossenes Feedback bereinigen.
	</p>
	<p class="basis">Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (Beantwortung Ihrer Nachricht).</p>
</section>

<section>
	<h2>9. KI-Funktionen</h2>
	<p>
		Wenn Sie den KI-Chat oder andere KI-Funktionen nutzen, wird Ihre Eingabe zur Beantwortung an
		einen der KI-Anbieter Groq, OpenAI oder Google übermittelt. Bitte geben Sie dort keine
		sensiblen personenbezogenen Daten ein. Der Verlauf wird gespeichert, um den Dienst zu
		betreiben und Fehler zu untersuchen.
	</p>
	<p class="basis">
		Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO, bei angemeldeten Nutzern lit. b. Speicherdauer:
		die Texte werden nach {retention.aiTurnBodies} Tagen entfernt, die übrigen Metadaten nach
		{retention.aiTurns} Tagen gelöscht.
	</p>
	<p>
		Spracheingabe: Wenn Sie im Chat oder im Showcase „Spracheingabe“ auf das Mikrofon drücken, fragt Ihr Browser nach dem Zugriff auf das Mikrofon und
		wandelt Ihre Sprache in Text um. Kann der Browser das auf Ihrem Gerät, bleibt der Ton dort; eventuell lädt er
		zuvor ein Sprachpaket von seinem Hersteller. Andernfalls sendet Ihr Browser den Ton, und zwar nur nachdem Sie im
		Hinweis zugestimmt haben, an seinen eigenen Online-Dienst, den sein Hersteller betreibt (zum Beispiel Google bei
		Chrome, Apple bei Safari) und der ihn nach seiner eigenen Datenschutzerklärung und möglicherweise in einem
		Drittland verarbeitet. Bietet diese Website es an und sind Sie angemeldet, gibt es einen dritten Weg,
		ebenfalls nur nach Ihrer Zustimmung im Hinweis: Eine Aufnahme von höchstens einer Minute geht über diese Website an
		Cloudflare, Inc. (USA), das sie in Text umwandelt. Wir speichern die Aufnahme nicht, und Cloudflare nach eigener
		Angabe auch nicht; wir zählen Ihre Aufnahmen pro Tag. Ohne Ihre Zustimmung wird der Weg nie gewechselt, und auf den
		ersten beiden erhält diese Website keinen Ton. Der Text erscheint im Nachrichtenfeld und erreicht uns erst, wenn Sie die
		Nachricht senden.
	</p>
	<p class="basis">
		Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (Bereitstellung der von Ihnen gewünschten Eingabe); für einen
		Online-Dienst Ihre im Hinweis erteilte Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Sie widerrufen sie an beiden Stellen unter
		„Einstellungen der Spracheingabe“ mit Wirkung für die Zukunft.
	</p>
	{#if PROVISIONING_STAGE === 'public'}
		<p>
			Neuronale Stimme (Vorlesen): Nur wenn Sie im Angebot in den Stimmeinstellungen zustimmen („Stimme ändern“ während ein Text vorgelesen wird, oder im Showcase „Vorlesen“), lädt Ihr Browser
			ein Stimmmodell direkt von Hugging Face, Inc. (USA). Hugging Face erhält Ihre IP-Adresse und übliche
			Anfragedaten (Browser, Zeitpunkt) und verarbeitet sie nach seiner eigenen Datenschutzerklärung; diese
			Website erhält weder diese Daten noch das Modell, und es werden weder Text noch Audio versendet. Unmittelbar
			davor fragt Ihr Browser bei GitHub, Inc. (USA, api.github.com) an, ob der genaue Quellcode der Sprachlaufzeit
			noch veröffentlicht ist; auch GitHub erhält dabei Ihre IP-Adresse und übliche Anfragedaten nach seiner eigenen
			Datenschutzerklärung. Das Modell
			und die Software, die es ausführt, werden anschließend im Speicher Ihres Browsers für diese Website
			aufbewahrt, bis Sie sie in den Stimmeinstellungen löschen, die Websitedaten löschen oder sich abmelden; die Sprache
			wird auf Ihrem Gerät berechnet und weder gespeichert noch versendet.
		</p>
		<p class="basis">
			Rechtsgrundlage: Ihre im Angebot erteilte Einwilligung (Art. 6 Abs. 1 lit. a DSGVO; für die Speicherung auf
			Ihrem Gerät § 25 Abs. 1 TDDDG). Sie widerrufen sie, indem Sie die Stimme in den Stimmeinstellungen löschen; danach wird
			nichts mehr abgerufen. Ihr Browser wendet sich selbst an Hugging Face und GitHub; diese Website übermittelt dafür keine
			personenbezogenen Daten in ein Drittland.
		</p>
	{/if}
</section>

<section>
	<h2>10. Namensprüfung</h2>
	<p>
		Wenn Sie einen Namen prüfen, wird er an das Markenregister der EUIPO, den LEI-Index der
		GLEIF, die Domain-Registries der geprüften Endungen und einen Websuche-Anbieter (Tavily oder
		Brave) übermittelt und anschließend verworfen. Der Name wird nicht in einer Datenbank
		gespeichert; ein Hash des Namens dient bis zu 24 Stunden als Zwischenspeicher-Schlüssel.
	</p>
	<p class="basis">Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (Beantwortung Ihrer Anfrage).</p>
</section>

<section>
	<h2>11. Missbrauchsschutz</h2>
	<p>
		Formulare und Schnittstellen sind durch eine Ratenbegrenzung und teilweise durch eine
		Rechenaufgabe (ALTCHA) geschützt, die ohne Drittanbieter auf diesem Server läuft. Die
		Ratenbegrenzung verwendet Ihre IP-Adresse (bei IPv6 deren erste 64 Bit) als Schlüssel eines
		Zählers im Zwischenspeicher (Upstash). Der Schlüssel verfällt das Doppelte des Zeitfensters der
		Begrenzung plus eine Sekunde nach seiner letzten Verwendung: bei den meisten Begrenzungen nach
		etwa zwei Minuten, bei stündlichen nach etwa zwei Stunden. Ist der Zwischenspeicher nicht
		erreichbar, werden die Zähler stattdessen im Arbeitsspeicher des Servers geführt; dort wird ein
		Eintrag entfernt, wenn die Serverinstanz endet oder neuere Einträge ihn verdrängen, meist
		innerhalb von Stunden, ohne garantierte Frist.
	</p>
	<p class="basis">Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (Schutz vor Missbrauch).</p>
</section>

<section>
	<h2>12. Empfänger und Übermittlung in Drittländer</h2>
	<p>Folgende Dienstleister verarbeiten Daten in unserem Auftrag (Art. 28 DSGVO):</p>
	<ul>
		{#each recipients as recipient}
			<li><strong>{recipient.name}</strong>: {recipient.role}</li>
		{/each}
	</ul>
	<p>
		Bei Anbietern mit Sitz in den USA erfolgt die Übermittlung auf Grundlage des
		EU-U.S. Data Privacy Framework, soweit der Anbieter zertifiziert ist, im Übrigen auf Grundlage
		der EU-Standardvertragsklauseln (Art. 46 Abs. 2 lit. c DSGVO). An Telegram in den Vereinigten Arabischen Emiraten
		gehen Daten nur, wenn Sie Telegram selbst wählen, weil das von Ihnen Gewünschte ohne sie nicht möglich ist
		(Art. 49 Abs. 1 lit. b DSGVO).
	</p>
</section>

<section>
	<h2>13. Ihre Rechte</h2>
	<p>
		Sie haben das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17),
		Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch
		gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21 DSGVO). Eine Einwilligung
		können Sie jederzeit mit Wirkung für die Zukunft widerrufen. Angemeldete Nutzer können ihre
		Daten im Konto selbst einsehen, exportieren und löschen; alle anderen Anfragen richten Sie an
		<a href="mailto:{operator.email}">{operator.email}</a>.
	</p>
	<p>
		Ohne Konto können Sie die Analyse-Sitzung, die Ihr Browser gerade hält, unter
		<a href={localizeHref('/showcases/analytics/my-data')}>Meine Daten</a> einsehen und löschen.
		Frühere Besuche ordnen wir nicht über die Adresse zu, weil eine geteilte Adresse Daten anderer
		träfe; nach Löschung ihres Tagesschlüssels gehören sie niemandem mehr zu (Art. 11 DSGVO).
	</p>
	<p>
		Sie können sich bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO), etwa bei
		der für uns zuständigen
		<a href="https://www.ldi.nrw.de" target="_blank" rel="noreferrer noopener">
			Landesbeauftragten für Datenschutz und Informationsfreiheit Nordrhein-Westfalen
		</a>.
	</p>
	<p>
		Eine automatisierte Entscheidungsfindung oder ein Profiling nach Art. 22 DSGVO findet nicht
		statt. Sie sind nicht verpflichtet, Daten bereitzustellen; ohne Verbindungsdaten kann die
		Website jedoch nicht ausgeliefert werden.
	</p>
</section>

<section>
	<p class="note">Stand: {REVIEWED_ON}</p>
</section>
