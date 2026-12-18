const fixesData = require('./fixes.json');

const PLATFORMS = fixesData.PLATFORMS;
const RULES = fixesData.RULES;

/**
 * Retrieve structured plain-language metadata and 6-platform code snippets for a rule key.
 */
const getFixInfo = (key) => RULES[key] || null;

const getFixSnippets = (key) => (RULES[key] ? RULES[key].snippets : null);

module.exports = {
  PLATFORMS,
  RULES,
  getFixInfo,
  getFixSnippets,
};
