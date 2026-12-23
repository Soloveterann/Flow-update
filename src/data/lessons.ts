export interface AdvancedLesson {
  id: string;
  title: string;
  subtitle: string;
  kind: 'technique' | 'conceptual';
  level: 'Intermediate' | 'Advanced';
  whatItIs: string;
  whenUseful: string;
  howItWorks: string[];
  visualExample: {
    label: string;
    setup: string;
    sequence: string;
    note: string;
  };
  practicalExercise: string;
  commonMistakes: string[];
  whenNotToUse: string;
}

export const ADVANCED_LESSONS: AdvancedLesson[] = [
  {
    id: 'keyhole',
    title: 'Keyhole F2L',
    subtitle: 'Solve one piece using an unsolved neighboring slot',
    kind: 'technique',
    level: 'Intermediate',
    whatItIs:
      'Keyhole is an intuitive shortcut where you temporarily align the D layer so an open (unsolved) slot sits beneath the middle-layer edge or corner position you need to fill, insert the single piece in 3 moves, then undo the D alignment.',
    whenUseful:
      'Best on your first or second F2L pair when a corner is already solved in the wrong-or-right slot and its matching edge is sitting in the U layer (or vice versa), while at least one other F2L slot is still empty.',
    howItWorks: [
      'Spot a solved corner in its home slot (or solved edge in the E layer) with at least one empty neighboring slot.',
      'Rotate D/D\'/D2 to bring the empty "keyhole" slot under the target position.',
      'Insert the matching piece into the target layer without disturbing solved slots (e.g. R U\' R\' or U R U\' R\').',
      'Undo the D turn so your cross and previously solved pairs realign.',
    ],
    visualExample: {
      label: 'Keyhole edge drop (FR solved corner, FL empty)',
      setup: "R U R' D' R U' R' D",
      sequence: "D' R U R' D",
      note: 'A standard D-aligned insertion idea: practice slowly with your physical cube keeping the white cross intact.',
    },
    practicalExercise:
      'Scramble only the cross + 1 solved corner using an empty neighbor slot. Close your eyes after planning D, insert the edge, then realign D. Repeat 5 times until the D setup feels automatic.',
    commonMistakes: [
      'Forgetting to undo the D alignment before moving on to the next pair.',
      'Using an already-solved slot as the keyhole and breaking a completed pair.',
      'Doing keyhole on the 4th pair — there is no empty slot left!',
    ],
    whenNotToUse:
      'Avoid keyhole when all remaining slots are filled (4th pair), or when a standard 3–4 move pair insertion is faster without a D turn.',
  },
  {
    id: 'pseudoslotting',
    title: 'Pseudoslotting',
    subtitle: 'Pair mismatched corners and edges using an intentional D offset',
    kind: 'technique',
    level: 'Advanced',
    whatItIs:
      'Pseudoslotting generalizes keyhole: you solve a corner belonging to one slot together with an edge belonging to another slot by temporarily offsetting the D layer, then align D once both pseudopairs or the final pair are done.',
    whenUseful:
      'Most effective when two different pairs are both close to forming mismatched "pseudo" pairs — cutting two awkward 8-move solves down into one smooth insert plus a D adjustment.',
    howItWorks: [
      'Notice when a corner and an edge align like a valid F2L pair even though their colors belong to adjacent/opposite slots.',
      'Confirm the D offset required (D, D\', or D2) so the slot beneath the edge actually matches that corner relative to the shifted cross.',
      'Insert the pseudo pair using normal F2L triggers.',
      'Finish solving with the D offset remembered and realign the cross with D/D\'/D2 at the end of F2L.',
    ],
    visualExample: {
      label: 'Concept demo: shifted D offset insert',
      setup: "D R U' R' D'",
      sequence: "D R U R' D'",
      note: 'Conceptual illustration of how D shifts create a temporary home slot. Verify color offsets on your physical cube before using in timed solves.',
    },
    practicalExercise:
      'Set up two solved pairs, pop out FR and FL, then intentionally swap the two edges with a D turn. Practice recognizing the shifted cross alignment and realigning D cleanly at the end.',
    commonMistakes: [
      'Losing track of which D offset is active during fast solves and inserting the wrong color.',
      'Pausing longer to verify a pseudoslot than a normal pair would have taken.',
    ],
    whenNotToUse:
      'Skip pseudoslotting whenever recognition takes more than a quick glance, or when you already have a clean standard pair ready.',
  },
  {
    id: 'multislotting',
    title: 'Multislotting',
    subtitle: 'Influence the next pair while inserting the current one',
    kind: 'technique',
    level: 'Advanced',
    whatItIs:
      'Multislotting is the art of choosing an alternative insert for your current F2L pair so that the next pair\'s corner and edge end up in a better case (split up, oriented, or even pre-paired) instead of getting trapped.',
    whenUseful:
      'Useful when you already see the pieces for pair #2 while solving pair #1 and have a choice between two fast inserts (for example, R U\' R\' versus U\' R U2 R\' or sledgehammer R\' F R F\').',
    howItWorks: [
      'Before finishing pair #1, locate at least one piece of pair #2 (corner or edge).',
      'Predict whether your default insert keeps that piece in the U layer or buries it in the middle/bottom layer.',
      'If your default insert traps it, pick a simple variation (extra U, back insert, or sledgehammer) that leaves pair #2 visible and separated.',
    ],
    visualExample: {
      label: 'Insert variation comparison',
      setup: "R U R' U'",
      sequence: "U R U' R'",
      note: 'Simple inserts differ in how they cycle U-layer pieces. Compare standard vs sledgehammer finishes in Case Detail to watch the rest of the U layer move.',
    },
    practicalExercise:
      'During slow untimed solves, pause right before every pair insert. Predict where one other unsolved corner moves after your insert, then verify your prediction.',
    commonMistakes: [
      'Learning dozens of obscure multislotting algorithms before mastering basic lookahead.',
      'Adding extra cube rotations just to preserve a minor U-layer position.',
    ],
    whenNotToUse:
      'Avoid forcing multislotting during timed solves until your current pair execution is completely muscle-memory automatic.',
  },
  {
    id: 'pair-preservation',
    title: 'Pair Preservation',
    subtitle: 'Solve one pair without breaking an already formed pair',
    kind: 'technique',
    level: 'Intermediate',
    whatItIs:
      'When you spot a "free pair" already connected in the U layer or sitting cleanly in another slot, pair preservation chooses moves that keep that pair intact while you finish the pair you are currently working on.',
    whenUseful:
      'Whenever you notice two matching pieces already touching properly while you are about to execute a setup or insert for another slot.',
    howItWorks: [
      'Recognize an intact corner-edge pair early during inspection or mid-solve.',
      'Note which face/side of the U layer it occupies.',
      'Use an alternative insertion angle (such as L\' U L, back slot R\' U R, or a harmless U move first) so your trigger does not split the preserved pair.',
    ],
    visualExample: {
      label: 'Preserving a U-layer pair while inserting FR',
      setup: "U' R U' R' U2",
      sequence: "U2 R U R'",
      note: 'Notice how moving the U layer first repositions pieces away from the R face turn before inserting.',
    },
    practicalExercise:
      'Place one formed pair in the U layer, scramble a second pair lightly, and insert the second pair without splitting the first. Notice how often one extra U turn saves 6+ moves later.',
    commonMistakes: [
      'Splitting a free pair blindly because of rigid muscle memory on R U R\'.',
      'Spending so much time protecting a free pair that you pause for 2 seconds.',
    ],
    whenNotToUse:
      'If protecting the free pair requires a rotation plus awkward moves, breaking it and re-pairing cleanly may still be faster.',
  },
  {
    id: 'efficient-insertion',
    title: 'Efficient Pair Insertion',
    subtitle: 'Cut unnecessary rotations and regrips on every slot',
    kind: 'technique',
    level: 'Intermediate',
    whatItIs:
      'Efficient insertion focuses on solving pairs into the right slot using the shortest ergonomic trigger — favoring back slots early, front slots late, and rotationless inserts (f moves, sledgehammers, wide moves) when they actually save time.',
    whenUseful:
      'Every single solve! Filling back slots (BL and BR) first keeps the front of the cube open so your eyes see more stickers without rotating.',
    howItWorks: [
      'Solve back-slot pairs first when choices are roughly equal so remaining unsolved pieces stay visible in front.',
      'Use rotationless inserts (like sledgehammer R\' F R F\' or hedgeslammer F R\' F\' R) when they are finger-trick friendly.',
      'Compare move count alongside your own comfort rating — a shorter algorithm is not always faster if it forces a bad regrip.',
    ],
    visualExample: {
      label: 'Sledgehammer vs standard rotation insert',
      setup: "F R' F' R",
      sequence: "R' F R F'",
      note: 'Sledgehammer inserts without a y rotation and can also orient U-layer edges. Open any case and tap Compare to weigh trade-offs.',
    },
    practicalExercise:
      'Practice 10 solves where you force yourself to solve BL or BR before FR whenever both options exist. Notice how much clearer the remaining front pairs become.',
    commonMistakes: [
      'Rotating automatically before checking whether a back-slot insert works.',
      'Forcing awkward F/B/S moves just because they have 0 rotations.',
    ],
    whenNotToUse:
      'Do not use a rotationless alg that causes lockups or regrips slower than a clean y rotation + R/U trigger.',
  },
  {
    id: 'edge-orientation-awareness',
    title: 'Edge Orientation (EO) Awareness',
    subtitle: 'Read good vs bad edges to avoid surprise rotations',
    kind: 'conceptual',
    level: 'Intermediate',
    whatItIs:
      'Conceptual lesson: In CFOP F2L, an edge is "good" (oriented) if it can be solved using only R, U, L, and D moves without F/B turns or y rotations. A "bad" edge requires either a cube rotation or an F/B/f/S move to orient and solve.',
    whenUseful:
      'Recognizing whether an F2L edge is good or bad immediately tells you whether to solve that slot right now from the current angle or save/rotate for it.',
    howItWorks: [
      'Hold your cross color on bottom (D). Look at the target F2L edge sticker.',
      'If it is in the U layer: compare its side sticker (not U-face sticker) to the F/B centers vs R/L centers.',
      'A quick practical rule: if you can insert the edge cleanly with R, U, and L moves, it is oriented for your current front angle.',
      'Remember that a y/y\' rotation flips which edges count as "good" for R/U/L solving — rotating once can fix multiple bad edges at once.',
    ],
    visualExample: {
      label: 'Conceptual trigger: flipping edge orientation with sledgehammer',
      setup: "R' F R F'",
      sequence: "F R' F' R",
      note: 'Conceptual lesson only — F/f/S moves change edge orientation. No unverified EO algorithm list is injected here.',
    },
    practicalExercise:
      'After solving the cross, point to all four unsolved F2L edges and ask: "Can I solve this into its slot using only R, U, L moves?" Check your guess by attempting the solve slowly.',
    commonMistakes: [
      'Memorizing orientation rules abstractly without tying them to a physical angle on your cube.',
      'Rotating back and forth between y and y\' instead of solving oriented pairs first.',
    ],
    whenNotToUse:
      'When solving your very first F2L pairs as a beginner — focus on comfortable recognition before optimizing EO.',
  },
  {
    id: 'eo-zbls-concepts',
    title: 'EO & ZBLS Concepts',
    subtitle: 'Understanding last-layer edge control during the final pair',
    kind: 'conceptual',
    level: 'Advanced',
    whatItIs:
      'Conceptual overview: ZBLS (Zborowski–Bruchem Last Slot) refers to solving the final F2L pair while simultaneously orienting all four last-layer edges so you always get a yellow cross on top (setting up OLL skip/ZBLL). This lesson explains the concept only — it is not a full ZBLS algorithm library.',
    whenUseful:
      'At an advanced stage when you want to avoid dot OLL cases by choosing sledgehammer (R\' F R F\') over standard insert (R U\' R\') on your 4th pair.',
    howItWorks: [
      'In CFOP, partial edge control (simple 4th-pair choices) gets most of the practical value with almost zero memorization.',
      'Count how many yellow (top-face) edge stickers are already facing up before inserting your 4th pair.',
      'If inserting with R U\' R\' would leave 0 edges oriented (a dot OLL), consider finishing with sledgehammer R\' F R F\' to flip two edges.',
      'Always treat full ZBLS as an optional advanced study topic after core F2L, back slots, and lookahead are solid.',
    ],
    visualExample: {
      label: 'Conceptual partial edge control check',
      setup: "R U' R'",
      sequence: "R U R'",
      note: 'Conceptual awareness lesson. Flow intentionally does not supply unverified ZBLS algorithm tables.',
    },
    practicalExercise:
      'On 10 slow solves, pause right before inserting your 4th F2L pair and count how many top-layer edges show your top color facing up. Try comparing R U\' R\' vs R\' F R F\' on your cube to observe the difference.',
    commonMistakes: [
      'Trying to memorize hundreds of ZBLS algorithms before reaching consistent sub-15 or sub-12 CFOP solves.',
      'Using edge control when it makes the 4th pair awkward or forces a long pause.',
    ],
    whenNotToUse:
      'Do not worry about ZBLS while still learning the 41 core F2L cases, back slots, or smooth lookahead.',
  },
];
