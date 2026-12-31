export const FEATURE_IDS = ['charts', 'maps', 'sheet', 'notes', 'search'] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];

export const moduleOf = (id: FeatureId) => `module.${id}`;
export const featureNameOf = (id: FeatureId) => `name.${id}`;
export const featureCardOf = (id: FeatureId) => `${featureNameOf(id)}.card`;
