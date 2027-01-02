import {F2L_CASES} from '../data/cases';
import {makeSlotKey, SLOTS} from '../data/slots';
import generated from '../data/standardScrambles.json';
import type {RawPracticeScramblePayload} from './practiceScrambles';

// Regenerate with node scripts/generate-prebaked-scrambles.mjs --standard.
const scrambles: Record<string, string[]> = generated;
export const variants: Record<string, string[]> = {};
export const standardDeck: RawPracticeScramblePayload = {
  records: F2L_CASES.flatMap(c => SLOTS.map(slot => {
    const key = makeSlotKey(c.case, slot);
    const [setup, ...rest] = scrambles[key];
    variants[key] = rest;
    return {
      category: 'F2L', subgroup: c.group, case: c.case, slot, name: c.name,
      scramble_setup: setup, solving_algorithm: c.slots[slot].algorithm,
    };
  })),
};
