/**
 * Response headers of the binding legal pages (/impressum, /privacy), paired with the
 * `<meta name="robots">` each page renders: the header is what a fetcher that does not parse HTML
 * sees, the meta what a renderer sees.
 *
 *   noindex    keep the postal address out of search indexes
 *   noarchive  no cached copy served from a results page
 *   nosnippet  no address preview even if the URL is indexed via a backlink
 *   noai       non-standard, honoured by a growing set of crawlers; free to send
 *
 * The pages are files: the routing table sends these headers with them
 * (`PAGE_FILE_HEADERS`, #lib/server/http/static-delivery.ts), and a rendered request sets them
 * in the page's load.
 */
export const LEGAL_PAGE_HEADERS: Readonly<Record<string, string>> = {
	'X-Robots-Tag': 'noindex, noarchive, nosnippet, noai, noimageai',
};
