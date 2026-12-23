import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it} from 'vitest';
import {
  buildCaseScramblesDataset,
  filterDatasetScrambles,
  getDatasetSetupForCaseSlot,
  type RawCaseScramblesPayload,
} from '../src/domain/caseScrambles';
import {generateHiddenPieceQuestion, locateStickerZone} from '../src/domain/coachingDrills';
import {SLOTS} from '../src/data/slots';

const RAW_JSON = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/assets/aistudio/f2l-case-scrambles_32dbcfff.json'), 'utf8'),
) as RawCaseScramblesPayload;

describe('F2L case scrambles dataset integration', () => {
  it('parses all 380 verbatim records (164 standard + 216 advanced)', () => {
    const dataset = buildCaseScramblesDataset(RAW_JSON);
    expect(dataset.records).toHaveLength(380);
    expect(dataset.standardRecords).toHaveLength(164);
    expect(dataset.advancedRecords).toHaveLength(216);

    expect(filterDatasetScrambles(dataset, 'all')).toHaveLength(380);
    expect(filterDatasetScrambles(dataset, 'standard')).toHaveLength(164);
    expect(filterDatasetScrambles(dataset, 'advanced')).toHaveLength(216);

    // Fallback without loaded dataset keeps standard 164 available synchronously
    expect(filterDatasetScrambles(null, 'standard')).toHaveLength(164);
    expect(filterDatasetScrambles(null, 'advanced')).toHaveLength(0);
  });

  it('returns verbatim scramble_setup for every standard case/slot pair', () => {
    const dataset = buildCaseScramblesDataset(RAW_JSON);
    for (const rec of dataset.standardRecords) {
      expect(getDatasetSetupForCaseSlot(Number(rec.case), rec.slot, dataset)).toBe(rec.scramble_setup);
      expect(SLOTS).toContain(rec.slot);
    }
  });

  it('uses dataset scrambles inside Hidden-Piece Deduction and verifies every answer', () => {
    const dataset = buildCaseScramblesDataset(RAW_JSON);
    const datasetSet = new Set(dataset.records.map(r => r.scramble_setup));
    for (let i = 0; i < 20; i++) {
      const q = generateHiddenPieceQuestion(i, dataset.records);
      expect(datasetSet.has(q.sequence)).toBe(true);
      const homeSticker =
        q.pieceLabel.includes('corner') && q.homeSlot === 'Front Right'
          ? 'D:2'
          : q.pieceLabel.includes('corner') && q.homeSlot === 'Front Left'
            ? 'D:0'
            : q.pieceLabel.includes('corner') && q.homeSlot === 'Back Right'
              ? 'D:8'
              : q.pieceLabel.includes('corner') && q.homeSlot === 'Back Left'
                ? 'D:6'
                : q.pieceLabel.includes('edge') && q.homeSlot === 'Front Right'
                  ? 'F:5'
                  : 'F:3';
      expect(q.correctZone).toBe(locateStickerZone(q.sequence, homeSticker));
    }
  });
});
