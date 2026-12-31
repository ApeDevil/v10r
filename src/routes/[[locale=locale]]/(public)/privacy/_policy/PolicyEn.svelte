<script lang="ts">
/** English translation of the privacy policy. Mirrors PolicyDe.svelte section by section; German is binding. */
import { localizeHref } from '#lib/i18n/index.ts';
import { type PolicyFacts, reviewedOn } from './policy-facts.ts';

let { operator, cookieNames, retention }: PolicyFacts = $props();

const REVIEWED_ON = reviewedOn('en-GB');

const cookies = $derived([
	{
		name: cookieNames.consent,
		purpose: 'Stores your choice in the cookie banner.',
		duration: `${cookieNames.consentDays} days`,
		basis: 'strictly necessary, § 25(2) TDDDG',
	},
	{
		name: cookieNames.session,
		purpose: 'Links the page views of one visit together.',
		duration: '30 minutes, extended on activity',
		basis: 'consent, § 25(1) TDDDG',
	},
	{
		name: 'better-auth.session_token',
		purpose: 'Keeps you signed in after you log in.',
		duration: 'until you log out or the session expires',
		basis: 'strictly necessary, § 25(2) TDDDG',
	},
	{
		name: 'discord_oauth_state',
		purpose: 'Protects linking a Discord account for notifications against forgery.',
		duration: '10 minutes',
		basis: 'strictly necessary, § 25(2) TDDDG',
	},
	{
		name: 'v10r_xd_session',
		purpose:
			'Keeps this browser signed in to a cross-device demo account you started on the showcase page (an isolated demo, never your account here; it stores the browser and system name of each demo session, no IP address).',
		duration: 'up to 2 hours, until you sign out of the demo or a session is revoked',
		basis: 'explicitly requested by you, § 25(2) TDDDG',
	},
	{
		name: 'v10r_xd_receiver',
		purpose: 'Binds a scanned cross-device QR code to the phone that scanned it, until you confirm or decline.',
		duration: '3 minutes',
		basis: 'explicitly requested by you, § 25(2) TDDDG',
	},
	{
		name: 'theme, PARAGLIDE_LOCALE, v10r_style, sidebar-width',
		purpose: 'Remember your colour scheme, language, display style and sidebar width.',
		duration: 'up to 1 year',
		basis: 'explicitly requested by you, § 25(2) TDDDG',
	},
	{
		name: 'v10r:voice-input',
		purpose:
			'Voice input: the language you speak and where you chose to have your voice turned into text, including your agreement to an online service. No audio and no text is stored here.',
		duration: 'until you withdraw the agreement, choose again or clear the site’s data',
		basis: 'explicitly requested by you, § 25(2) TDDDG',
	},
	{
		name: 'desk-mode, desk-local',
		purpose:
			'Desk on this device: opens it again in the same mode and with the same panel arrangement. No project name, file name or text is stored here.',
		duration: "the mode until you switch back, the arrangement until you clear the site's data",
		basis: 'explicitly requested by you, § 25(2) TDDDG',
	},
	{
		name: 'workspace-remote-runs',
		purpose:
			'Remembers that this browser may offer a service for work on documents of this device and asks you each time. Nothing is stored while work stays on this device.',
		duration: 'until you switch back or clear the site’s data',
		basis: 'explicitly requested by you, § 25(2) TDDDG',
	},
	{
		name: 'portable-workspace',
		purpose:
			"Reference to a folder on your device that you asked this browser to remember: the folder with its name, the workspace's identifier, the date you last opened it and the date of your last complete backup file. Your documents stay in that folder and are not sent to us.",
		duration: "until you choose “Forget”, log out or clear the site's data",
		basis: 'explicitly requested by you, § 25(2) TDDDG',
	},
	{
		name: 'offline-desk',
		purpose:
			'Application files that open the Desk on this device without a connection, stored when you ask for it and renewed with each version of this website. It holds none of your documents, names or account data.',
		duration: "until you log out or clear the site's data",
		basis: 'explicitly requested by you, § 25(2) TDDDG',
	},
]);

const recipients = [
	{ name: 'Vercel Inc., USA', role: 'website hosting, server logs, Web Analytics (only after consent)' },
	{ name: 'Neon Inc., USA', role: 'database (accounts, statistics, feedback, AI conversations)' },
	{ name: 'Upstash Inc., USA', role: 'cache and abuse protection (rate limiting)' },
	{
		name: 'Cloudflare Inc., USA',
		role: 'file storage (R2) for files of signed-in users; turning recordings into text (Workers AI), only after you agree',
	},
	{ name: 'Neo4j Inc., USA', role: 'graph database (Aura) for showcase data' },
	{ name: 'Resend Inc., USA', role: 'sending emails (sign-in codes, security notices, summaries you switched on)' },
	{
		name: 'Discord Inc., USA; Telegram FZ-LLC, UAE',
		role: 'sign-in and delivering notifications, only if you choose them',
	},
	{ name: 'Groq Inc., OpenAI LLC, Google LLC (all USA)', role: 'processing AI requests' },
	{ name: 'Render Services Inc., USA (servers in Frankfurt)', role: 'running a sample service; receives no user data' },
];
</script>

<section>
	<h2>1. Controller</h2>
	<address>
		{operator.name}<br />
		{operator.street}<br />
		{operator.postalCode} {operator.city}<br />
		{operator.country}<br />
		Email: <a href="mailto:{operator.email}">{operator.email}</a>
	</address>
	<p>
		v10r.dev is run by a private individual without commercial intent. No data protection officer has been
		appointed, and none is required by law.
	</p>
</section>

<section>
	<h2>2. The essentials</h2>
	<p>
		There is no advertising, no third-party tracking before your consent and no fingerprinting. Without your
		consent, page views are only counted, without any identifier, and our scripts send nothing for statistics.
		Statistics never store IP addresses; the database keeps one only with a signed-in session (section 7). An
		account is optional and is not consent; the public pages work without signing in. The
		<a href={localizeHref('/showcases/privacy')}>privacy showcase</a> shows how the processing described here is
		implemented.
	</p>
</section>

<section>
	<h2>3. Hosting and server logs</h2>
	<p>
		The website is hosted by Vercel Inc. On every request Vercel processes the technically necessary connection
		data (IP address, time, requested address, browser identifier) to deliver the page and keep the service
		secure.
	</p>
	<p class="basis">Legal basis: Art. 6(1)(f) GDPR (secure and stable operation).</p>
</section>

<section>
	<h2>4. Visit statistics without consent</h2>
	<p>
		Without your consent, no record is stored per page view and no identifier is formed. When the server renders a
		page, it only increases a daily counter per page and country; the counter contains no IP address, no browser
		identifier and no other identifier. Pages delivered as ready-made files are not counted at all without
		consent.
	</p>
	<p>
		Requests from search engines, other bots and automated programs on rendered pages are counted separately, by
		kind of bot, page and response status, after a short stay in the cache (Upstash). The IP address is used only
		at that moment to check whether a request comes from an address range the bot's operator publishes, and is not
		stored.
	</p>
	<p class="basis">
		Legal basis: Art. 6(1)(f) GDPR (knowing which pages are used, detecting automated traffic). Storage period:
		page counters {retention.pageRequestCounts} days, bot counts {retention.botHits} days.
	</p>
</section>

<section>
	<h2>5. Analytics with consent</h2>
	<p>
		Only if you agree to analytics in the cookie banner does a script on our pages send statistics, and only then
		is a record stored per page view: a pseudonymous identifier (a hash of IP address and browser identifier under a
		key that changes every UTC day and is then deleted; the IP address itself is not stored, and visits on different
		days are not linked), the path without
		parameters, the time, the country, a coarse network class (for example, data centre), device type, browser,
		the referring site (domain only) and a session cookie that links the page views of one visit. Page load times
		(Web Vitals, with the page element concerned), time actively spent on a page, scroll depth, repeated or
		ineffective clicks, error messages and the name of a form field left without submitting (never its content)
		are recorded as well. Vercel Web Analytics is then loaded too; it sends page addresses and coarse location data
		to Vercel and sets no cookies.
	</p>
	<p>
		Your decision is logged with the time and the setting chosen, without any identifier of your connection, so
		that the consent can be demonstrated (Art. 7(1) GDPR). You can withdraw it at any time through
		"Cookie preferences" in the footer; collection then stops, events not yet sent are discarded, and the session
		cookie is deleted with the next request.
	</p>
	<p class="basis">
		Legal basis: Art. 6(1)(a) GDPR, § 25(1) TDDDG. Storage period: visit data {retention.events} days, after that
		only daily totals without any personal reference; consent records {retention.consent} days.
	</p>
</section>

<section>
	<h2>6. Cookies and local storage</h2>
	<div class="table-wrap">
		<table>
			<thead>
				<tr>
					<th>Name</th>
					<th>Purpose</th>
					<th>Duration</th>
					<th>Basis</th>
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
	<h2>7. User account</h2>
	<p>
		If you create an account, your email address if we have one, a password hash (never the password itself), your sessions
		(with IP address and browser identifier) and a log of security-relevant events (sign-in, sign-out, password change) are stored. If you sign in with
		Google, GitHub, Discord or Telegram, or link such an account, the sign-in happens on that provider's own page
		under its own privacy policy, and the provider learns that you sign in here. We receive your account identifier
		and name from it; from Google and GitHub also your email address and the address of your profile picture, from
		Discord your email address only if you have verified it there, from Telegram never an address. If we receive no
		email address, we store a made-up placeholder that can receive no mail instead, and no email is ever sent to
		you. Sign-in tokens from Google, GitHub and Discord are stored encrypted, those from Telegram are not stored.
		If you create recovery codes, we store only a keyed fingerprint of each unused code. If you
		link a Discord or Telegram account for notifications, we store its identifier and when a message
		was first accepted there. If you hide the account setup, we store when. Sign-in codes,
		security notices and, only if you switch them on, summaries of your notifications are sent by email through
		Resend. Security notices, for example about a new passkey or a removed channel, also go to every channel you
		linked. Content you create in your account stays stored until you delete it
		or the account. Only with analytics consent (section 5) are the account and desk pages you open and the
		commands you run there recorded under your account, as usage statistics.
	</p>
	<p>
		If you take part in a tribe, the community on a pattern page, we store what you write, your stars and critiques, what
		you joined and follow, your reports and your appeals. Posts and critiques are public under your name, except
		where they were hidden or removed. Whom you reported stays between you and the administrators. You can delete a
		post, withdraw a rating and leave at any time. Deleting your account deletes all of this; a report you sent stays
		open without your name and note.
	</p>
	<p class="basis">
		Legal basis: Art. 6(1)(b) GDPR (providing the account); for the security log, Art. 6(1)(f) GDPR; for usage
		statistics, Art. 6(1)(a) GDPR. Usage statistics in the account: {retention.userEvents} days. Deleting the account removes the associated data.
	</p>
</section>

<section>
	<h2>8. Feedback form</h2>
	<p>
		If you submit the feedback form, the category, subject, message, an optional rating and an optional email
		address for follow-up questions are stored. Only if you tick "Include technical context" are the page and
		area you came from, the app version, an error reference and (with analytics consent) your page trail on that
		visit stored too. Feedback sent while signed in is linked to your account, shown under My feedback, included
		in your data export and deleted with your account; if work on it has already begun, only your text and contact
		details are deleted and the non-personal engineering record remains. Otherwise the message stays stored until
		you ask for it to be deleted, or until we close it and clear old closed feedback.
	</p>
	<p class="basis">Legal basis: Art. 6(1)(f) GDPR (answering your message).</p>
</section>

<section>
	<h2>9. AI features</h2>
	<p>
		If you use the AI chat or other AI features, your input is sent to one of the AI providers Groq, OpenAI or
		Google to answer it. Please do not enter sensitive personal data there. The conversation is stored to run
		the service and investigate errors.
	</p>
	<p class="basis">
		Legal basis: Art. 6(1)(f) GDPR, for signed-in users Art. 6(1)(b). Storage period: the texts are removed after
		{retention.aiTurnBodies} days, the remaining metadata is deleted after {retention.aiTurns} days.
	</p>
	<p>
		Voice input: when you press the microphone in the chat or on the "Voice Input" showcase, your browser asks for access to the microphone and
		turns your speech into text. Where the browser can do that on your device, the audio stays there; it may first
		download a language package from its maker. Otherwise, and only after you agree in the notice, your browser sends
		the audio to its own online service, run by its maker (for example Google for Chrome, Apple for Safari), which
		processes it under its own privacy policy and possibly in a third country. If this website offers it and
		you are signed in, there is a third way, also only after you agree in the notice: a recording of up to one minute
		passes through this website to Cloudflare, Inc. (USA), which turns it into text. We do not store the recording,
		and Cloudflare states that it does not either; we count your recordings per day. The way never changes without your
		agreement, and on the first two this website receives no audio. The text appears in the message field and reaches us only when you send the message.
	</p>
	<p class="basis">
		Legal basis: Art. 6(1)(f) GDPR (providing the input you requested); for an online service, your consent given in
		the notice (Art. 6(1)(a) GDPR). You withdraw it under "Voice input settings" in either place, with effect for the
		future.
	</p>
	{#if PROVISIONING_STAGE === 'public'}
		<p>
			Neural voice (Read aloud): only after you agree in the offer in the voice settings ("Change voice" while a text is read aloud, or the showcase "Read aloud"), your browser downloads
			a voice model directly from Hugging Face, Inc. (USA). Hugging Face receives your IP address and ordinary
			request data (browser, time) and processes them under its own privacy policy; this site receives neither
			these data nor the model, and no text or audio is sent anywhere. Just before, your browser asks GitHub, Inc.
			(USA, api.github.com) whether the exact source code of the speech runtime is still published; GitHub likewise
			receives your IP address and ordinary request data under its own privacy policy. The model and the software that runs it are
			then kept in your browser's storage for this site until you delete them in the voice settings, clear the site's data
			or sign out; the speech is computed on your device and is neither kept nor sent.
		</p>
		<p class="basis">
			Legal basis: your consent given in the offer (Art. 6(1)(a) GDPR; for storing on your device § 25(1)
			TDDDG). You withdraw it by deleting the voice in the voice settings; nothing further is then requested. Your browser
			contacts Hugging Face and GitHub itself; this site transmits no personal data to a third country for this purpose.
		</p>
	{/if}
</section>

<section>
	<h2>10. Name check</h2>
	<p>
		If you check a name, it is sent to the EUIPO trade mark register, the GLEIF LEI index, the domain registries
		of the checked extensions and a web-search provider (Tavily or Brave), and then discarded. The name is not
		stored in a database; a hash of the name serves as a cache key for up to 24 hours.
	</p>
	<p class="basis">Legal basis: Art. 6(1)(f) GDPR (answering your request).</p>
</section>

<section>
	<h2>11. Abuse protection</h2>
	<p>
		Forms and interfaces are protected by rate limiting and in places by a computational challenge (ALTCHA) that
		runs on this server without any third party. Rate limiting uses your IP address (for IPv6, its first 64 bits)
		as the key of a counter in the cache (Upstash). The key expires twice the limit's time window plus one second
		after its last use: about two minutes for most limits, about two hours for hourly limits. If the cache is
		unavailable, the counters are kept in the server's memory instead; there an entry is removed when the server
		instance ends or newer entries displace it, usually within hours, without a guaranteed time.
	</p>
	<p class="basis">Legal basis: Art. 6(1)(f) GDPR (protection against abuse).</p>
</section>

<section>
	<h2>12. Recipients and transfers to third countries</h2>
	<p>The following service providers process data on our behalf (Art. 28 GDPR):</p>
	<ul>
		{#each recipients as recipient}
			<li><strong>{recipient.name}</strong>: {recipient.role}</li>
		{/each}
	</ul>
	<p>
		For providers based in the USA, transfers rely on the EU-U.S. Data Privacy Framework where the provider is
		certified, and otherwise on the EU Standard Contractual Clauses (Art. 46(2)(c) GDPR). Data goes to Telegram in
		the United Arab Emirates only if you choose Telegram yourself, because what you ask for is impossible without it
		(Art. 49(1)(b) GDPR).
	</p>
</section>

<section>
	<h2>13. Your rights</h2>
	<p>
		You have the right of access (Art. 15), rectification (Art. 16), erasure (Art. 17), restriction of processing
		(Art. 18), data portability (Art. 20) and to object to processing based on legitimate interests (Art. 21
		GDPR). You can withdraw consent at any time with effect for the future. Signed-in users can view, export and
		delete their data in their account themselves; send any other request to
		<a href="mailto:{operator.email}">{operator.email}</a>.
	</p>
	<p>
		Without an account, you can view and delete the analytics session your browser holds at
		<a href={localizeHref('/showcases/analytics/my-data')}>My data</a>. We do not match earlier visits by address,
		because a shared address would reach other people's data; once their day's key is deleted they belong to no
		one (Art. 11 GDPR).
	</p>
	<p>
		You can lodge a complaint with a data protection supervisory authority (Art. 77 GDPR), for example the one
		responsible for us, the
		<a href="https://www.ldi.nrw.de" target="_blank" rel="noreferrer noopener">
			State Commissioner for Data Protection and Freedom of Information of North Rhine-Westphalia
		</a>.
	</p>
	<p>
		There is no automated decision-making or profiling under Art. 22 GDPR. You are not obliged to provide any
		data; without connection data, however, the website cannot be delivered.
	</p>
</section>

<section>
	<p class="note">Last reviewed: {REVIEWED_ON}</p>
</section>
