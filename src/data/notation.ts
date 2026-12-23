import type {NotationGroup} from "../types";

export const NOTATION_GROUPS: NotationGroup[] = [
  {
    "title": "Face turns",
    "moves": [
      "U",
      "R",
      "F",
      "D",
      "L",
      "B"
    ],
    "description": "Clockwise quarter turn of that face as you look directly at it."
  },
  {
    "title": "Prime turns",
    "moves": [
      "R'",
      "U'",
      "F'",
      "L'",
      "D'",
      "B'"
    ],
    "description": "Apostrophe denotes a counter-clockwise quarter turn."
  },
  {
    "title": "Double turns",
    "moves": [
      "U2",
      "R2",
      "F2",
      "L2"
    ],
    "description": "Number 2 denotes a 180-degree half turn."
  },
  {
    "title": "Wide moves",
    "moves": [
      "r",
      "u",
      "f",
      "l",
      "d",
      "b"
    ],
    "description": "Lowercase moves (or Rw) turn the outer face and its adjacent middle slice."
  },
  {
    "title": "Slice moves",
    "moves": [
      "M",
      "M'",
      "E",
      "S"
    ],
    "description": "M follows L, E follows D, and S follows F."
  },
  {
    "title": "Cube rotations",
    "moves": [
      "x",
      "y",
      "y'",
      "z"
    ],
    "description": "Rotate the whole cube along the R, U, or F axis."
  }
];
