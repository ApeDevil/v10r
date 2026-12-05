/**
 * Every public page is written as a file by the build and served without running anything; a
 * route that cannot be says `prerender = false` and why (#lib/server/http/static-delivery.ts).
 * `'auto'` keeps each page in the function as well, for the requests the routing table sends
 * there: a signed-in visitor, or reader state in the address.
 */
export const prerender = 'auto';
