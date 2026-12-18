import fixesData from './fixes.json';

export const PLATFORMS = fixesData.PLATFORMS;
export const RULES = fixesData.RULES;

export function getFixInfo(key) {
  return RULES[key] || null;
}
