// The last check on a model's reply, shared by the AI routes. A model can state an amount or
// give a directive even when the prompt forbids it, so the route checks the text as well.

// A reply the member must never hear from the assistant. The voice engine replaces one that matches
// with a generic line, so the routes must never return one either.
//  - a directive to take, buy, start or stop something ("you should take it", "start a supplement now")
const DIRECTIVE = /\byou (?:need|must|should|have) (?:to )?(?:take|buy|start|stop|use)\b|\b(?:start|stop|begin|quit|buy)\s+(?:a|an|the|taking|using|your)\s+(?:[a-z]+\s+)?(?:supplement|medication|medicine|dose|peptide|capsule|tablet|stack|regimen)s?\b/i;
//  - a finding about the member's health ("you are deficient", "you have a vitamin D deficiency")
const CONDITION = /\byou are (?:deficient|sick|ill)\b|\byou (?:have|may have|could have|might have)(?: an? | the )?[a-z' -]{0,40}\b(?:deficien\w*|insufficien\w*|diseases?|disorders?|illness)\b/i;
//  - claimed medical authority
const AUTHORITY = /\bdiagnos\w*|prescrib\w*\b/i;
export const UNSAFE_REPLY = new RegExp(`(?:${DIRECTIVE.source}|${CONDITION.source}|${AUTHORITY.source})`, 'i');
export const SAFE_REPLY = 'That is a decision for a licensed clinician or pharmacist. I can only share general wellness information.';
// a number with an amount unit is the shape of a dose. Not inside brackets, where product names carry
// their amounts ("Magnesium Glycinate (Elemental 400mg)"), and not a lab unit (65 mg/dL).
export const AMOUNT = /\b\d+(?:[.,]\d+)?\s?(?:mg|mcg|g|grams?|milligrams?|iu|international units?)\b(?!\s*\/)/i;
export const NO_AMOUNT_REPLY = 'I can’t suggest an amount of any supplement. A licensed clinician or pharmacist can say what is right for you.';
// an amount of a nutrient in food is a nutrition fact, not a dose: "30 g of protein", "2 g per kg"
const FOOD_AMOUNT = /\b\d+(?:[.,]\d+)?\s?(?:g|grams?|milligrams?|mg)\s+(?:of\s+)?(?:protein|carb(?:s|ohydrates?)?|fat|fats|fibre|fiber|water|per\s+(?:kg|kilo))/gi;

/**
 * The text a route may send: the model's reply, or the fixed line that replaces an unsafe one.
 * @param {string} text the model's reply
 * @param {{ food?: boolean }} [opts] food: keep amounts of nutrients in food (used by the member coach, where nutrition is a common question)
 */
export function guardReply(text, opts = {}) {
  const plain = String(text || '').replace(/\([^)]*\)/g, ' ');
  if (UNSAFE_REPLY.test(text)) return SAFE_REPLY;
  if (AMOUNT.test(opts.food ? plain.replace(FOOD_AMOUNT, ' ') : plain)) return NO_AMOUNT_REPLY;
  return String(text || '').slice(0, 600);
}
