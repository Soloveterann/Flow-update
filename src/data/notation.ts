import type {NotationGroup} from "../types";

export const NOTATION_GROUPS: NotationGroup[] = [
  {
    title: 'Standard moves',
    moves: ['U', "U'", 'R', "R'", 'F', "F'", 'D', "D'", 'L', "L'", 'B', "B'"],
    description: 'Turn one outer face a quarter turn clockwise or counter-clockwise.',
  },
  {
    title: 'Wide moves',
    moves: ['u', "u'", 'r', "r'", 'f', "f'", 'd', "d'", 'l', "l'", 'b', "b'"],
    description: 'Turn an outer face together with its adjacent middle layer.',
  },
  {
    title: 'Slice moves',
    moves: ['M', "M'", 'E', "E'", 'S', "S'"],
    description: 'Turn only a middle layer.',
  },
  {
    title: 'Cube rotations',
    moves: ['x', "x'", 'y', "y'", 'z', "z'"],
    description: 'Rotate the whole cube.',
  },
];
