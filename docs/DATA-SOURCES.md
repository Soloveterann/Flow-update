# Flow training data

The original algorithm archive identifies [ZKT Timer](https://zktimer.app/trainer/algorithms/f2l) as its source. The previous case setup file identified the same source. The archive includes common cubing sequences. Its source label records provenance and does not establish who authored individual moves or permission to redistribute the collection. Confirm distribution rights before commercial release.

## Curation

The library retains case IDs and primary choices for compatibility. Flow excludes whole-cube rotations from solutions, transforms rotated primaries to the original frame and checks the cross and relevant pairs with its own sticker simulator. Advanced solutions can solve one pair while leaving the other slot open. Two invalid back-left alternatives for standard cases 1 and 2 were replaced by searching short insertions with a U-layer setup, a side turn, another U-layer turn and an inverse side turn, optionally with a wide turn and slice adjustment.

## Practice generation

Run `node scripts/generate-prebaked-scrambles.mjs` with the lockfile dependencies installed. The input is the existing case archive, including its reference positions. Flow normalizes centers, randomizes free last-layer pieces with a seeded generator and uses cubing.js to solve the resulting positions. It reverses each result and rejects rotations, duplicate variants, direct inverse solutions and changes to the target pieces or cross. The first scramble per slot goes into the practice deck and the other three into the offline variant pool. The generated scrambles use the archive's case definitions and solution labels.

Run `npm test` to verify the archive and the four generated scrambles per slot against the original reference positions. Never ship private notes, pictures or user exports in the training directory.
