// The dependency-free helpers carried over from the earlier Content Studio project (prd/code there).
// They are CommonJS files; a plain default import works in Node and is bundled normally by Next.
import angles from "./validate-angles.cjs"; // computeRules, validateAngles, doNotRepeat, PILLARS, HOOKS
import picker from "./pick-angles.cjs"; // pickAngles, parseMix
import writer from "./writer.cjs"; // writerPrompt, normalizePost, validatePost, repairAndCheck

export { angles, picker, writer };
