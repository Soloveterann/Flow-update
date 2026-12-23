# Enhanced Finger-Trick Visualisation System

This document describes the architecture of Flow's 6-phase finger-trick visualisation system and how to extend it with new moves, techniques, or grips.

## Architecture Overview

1. **Synchronization & Procedural 3D Hand Rig (`CubeStage` → `FingerTrickStage` → `ProceduralHandsController`)**
   - `FingerTrickStage` writes the active step, preview grip, regrip progress, dominant hand, realism mode, and theme accent into `handRigStateRef` and wakes the renderer via `handRigWakeRef` without per-frame React re-renders.
   - `cubeStageRuntime.ts` lazily mounts `ProceduralHandsController` inside the Three.js scene **only** when `handRigStateRef` is provided (so Learn/Practice/Guide cube stages pay zero overhead).
   - Both hands are generated procedurally in pure TypeScript (`src/components/three/handGeometry.ts`) via an SDF field + Surface Nets extraction, analytic gradient normals, top-4 normalized bone skin weights, and volume-preserving half-angle helper bones at each joint.
   - Rendering uses a depth prepass (`colorWrite: false, depthWrite: true`) followed by a translucent Fresnel skin pass (`opacity ~0.36–0.42`, soft `--t-accent` highlight on the active finger) so Rubik's Cube stickers remain readable through the fingers.

2. **3D Pose Solver & Springs (`src/domain/handPoseAdapter.ts`, `src/components/three/handRig.ts`)**
   - Maps all 8 `GripId`s to 3D wrist/finger poses, enforces cube bounding-box clearance (`±1.5 + margin`), applies tendon coupling between neighboring fingers, drives damped-spring secondary motion (instant snap under reduced motion or legacy mode), and mirrors coordinates/rotations cleanly for left-handed dominance.
   - Uses `resolveContactPoint3D` and `parseMove()` to articulate the active finger along the moving layer's circular arc during turns, and lifts wrists smoothly outward during synthetic regrips.

3. **Physical Timing Profiles (`src/domain/motionProfiles.ts`)**
   - Every technique in `FINGER_TRICK_LIBRARY` defines `timing: { durationMs, easing, preloadMs, recoilPx }`.
   - Playback speed scales both turn durations and regrip durations proportionally; `estimateSequenceExecutionMs` aggregates total execution time.

4. **Grip-Transition Graph & Explicit Regrips (`src/data/fingerTricks.ts`, `src/domain/fingerTricks.ts`)**
   - `GRIP_TRANSITIONS` defines all 64 ordered transitions among the 8 grips (`none`, `follow-through`, `regrip-necessary`, `regrip-avoidable`).
   - `resolveExecutionSequence` deterministically inserts synthetic regrip steps before moves that require/avoid a grip shift without altering the original algorithm notation or cube state.

5. **3D Motion Projection & Legacy Helpers (`src/domain/motionProjection.ts`, `src/domain/handAnatomy.ts`, `src/domain/handDepthAndHandedness.ts`)**
   - `resolveContactPoint3D` and `sampleTurnArc3D` provide canonical 3D contact coordinates and rotation arcs.
   - `handDepthAndHandedness.ts` handles dominant-hand copy mirroring (`formatMirroredFingerLabel`, `mirrorHandInstructionText`, `mirrorStepPresentationForHand`) while leaving cube orientation and move notation untouched.

## Extending the System

- **Adding a new move / technique**
  1. Add a `FingerTrickDefinition` entry to `FINGER_TRICK_LIBRARY` in `src/data/fingerTricks.ts` with `startGrip`, `endGrip`, `motions`, `contactPoint3D`, and `timing`.
  2. If the move has wide aliases (e.g., `Uw` → `u`), add normalization in `getTechniquesForMove` (`src/data/fingerTricks.ts`) and `normalizeSingleToken` / `normalizeAlgForLookup` (`src/domain/fingerTricks.ts`).
- **Adding a new grip**
  1. Add the grip ID to `GripId` in `src/types/fingerTricks.ts`.
  2. Add its `GripDefinition` (including `frontAnchors` and `frontAnchorDepth`) to `GRIP_DEFINITIONS` in `src/data/fingerTricks.ts`.
  3. Populate all ordered `from->to` and `to->from` pairs in `GRIP_TRANSITIONS` so the graph remains complete.
- **Verification**
  - Run `npm run lint`, `npm test`, and `npm run build` after any change. `tests/phase7Audit.test.ts` verifies all 41 F2L cases, all 4 slots, every alternative, and all 164 setups with zero generic fallbacks.
