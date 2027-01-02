import {existsSync, readFileSync} from 'node:fs';
import {PRACTICE_SCRAMBLES_URL, type RawPracticeScramblePayload} from '../src/domain/practiceScrambles';
import {standardDeck} from '../src/domain/standardPractice';

const path = 'public/' + PRACTICE_SCRAMBLES_URL;
export const hasDeck = existsSync(path);
export const deck: RawPracticeScramblePayload = hasDeck
  ? JSON.parse(readFileSync(path, 'utf8'))
  : standardDeck;

// Exercise Advanced filtering and key isolation even in Standard-only builds.
export const mixedDeck = hasDeck ? deck : {
  records: [...deck.records, ...deck.records.slice(0, 12).map(r => ({
    ...r, category: 'Advanced F2L',
    subgroup: ['Trapped Corner', 'Trapped Edge', 'Both Pieces Trapped'][Number(r.case) - 1],
  }))],
};
