/** The published main pages the landing presents as engineering disciplines, in navigation order. */
export const DISCIPLINE_HREFS = ['/ontology', '/code-garden', '/ced', '/scalability', '/assurance'] as const;
export type DisciplineHref = (typeof DISCIPLINE_HREFS)[number];
