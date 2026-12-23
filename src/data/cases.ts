import type {F2LCase} from "../types";

export const F2L_CASES: F2LCase[] = [
  {
    "case": 1,
    "name": "F2L - 1",
    "group": "Standard Inserts",
    "slots": {
      "Front Right": {
        "algorithm": "U R U' R'",
        "alternatives": [
          "R' F R F'"
        ],
        "setup": "R U R' U'"
      },
      "Front Left": {
        "algorithm": "F' r U r'",
        "alternatives": [
          "d R U' R'"
        ],
        "setup": "L F' L' F"
      },
      "Back Right": {
        "algorithm": "U f R' f'",
        "alternatives": [
          "r' U' R U M'"
        ],
        "setup": "f R f' U'"
      },
      "Back Left": {
        "algorithm": "U L U' L'",
        "alternatives": [
          "L' f U f'"
        ],
        "setup": "L U L' U'"
      }
    }
  },
  {
    "case": 2,
    "name": "F2L - 2",
    "group": "Standard Inserts",
    "slots": {
      "Front Right": {
        "algorithm": "F R' F' R",
        "alternatives": [
          "U' F' U F"
        ],
        "setup": "R' F R F'"
      },
      "Front Left": {
        "algorithm": "U' L' U L",
        "alternatives": [
          "L F' L' F"
        ],
        "setup": "L' U' L U"
      },
      "Back Right": {
        "algorithm": "U' R' U R",
        "alternatives": [
          "R f' U' f"
        ],
        "setup": "R' U' R U"
      },
      "Back Left": {
        "algorithm": "l U L' U' M'",
        "alternatives": [
          "U' f' L f"
        ],
        "setup": "R' U' R d"
      }
    }
  },
  {
    "case": 3,
    "name": "F2L - 3",
    "group": "Standard Inserts",
    "slots": {
      "Front Right": {
        "algorithm": "F' U' F",
        "alternatives": [],
        "setup": "F' U F"
      },
      "Front Left": {
        "algorithm": "L' U' L",
        "alternatives": [],
        "setup": "L' U L"
      },
      "Back Right": {
        "algorithm": "R' U' R",
        "alternatives": [],
        "setup": "R' U R"
      },
      "Back Left": {
        "algorithm": "f' L' f",
        "alternatives": [],
        "setup": "f' L f"
      }
    }
  },
  {
    "case": 4,
    "name": "F2L - 4",
    "group": "Standard Inserts",
    "slots": {
      "Front Right": {
        "algorithm": "R U R'",
        "alternatives": [],
        "setup": "R U' R'"
      },
      "Front Left": {
        "algorithm": "F U F'",
        "alternatives": [],
        "setup": "F U' F'"
      },
      "Back Right": {
        "algorithm": "f R f'",
        "alternatives": [],
        "setup": "f R' f'"
      },
      "Back Left": {
        "algorithm": "L U L'",
        "alternatives": [],
        "setup": "L U' L'"
      }
    }
  },
  {
    "case": 5,
    "name": "F2L - 5",
    "group": "Disconnected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "U' R U R' U2 R U' R'",
        "alternatives": [
          "F2 L' U' L U F2"
        ],
        "setup": "R U R' U2 R U' R' U"
      },
      "Front Left": {
        "algorithm": "U R' F r U' r' F' R",
        "alternatives": [
          "U2 F R U R' U2 F'"
        ],
        "setup": "R' F r U r' F' R U'"
      },
      "Back Right": {
        "algorithm": "U' R' F R U R' U' F' R",
        "alternatives": [
          "U r' U R U' R' U' r"
        ],
        "setup": "R' F U R U' R' F' R U"
      },
      "Back Left": {
        "algorithm": "U' L U L' U2 L U' L'",
        "alternatives": [],
        "setup": "L U L' U2 L U' L' U"
      }
    }
  },
  {
    "case": 6,
    "name": "F2L - 6",
    "group": "Disconnected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "U' r U' R' U R U r'",
        "alternatives": [],
        "setup": "r U' R' U' R U r' U"
      },
      "Front Left": {
        "algorithm": "U L' U' L U2 L' U L",
        "alternatives": [
          "F2 R U R' U' F2"
        ],
        "setup": "F2 U R U' R' F2"
      },
      "Back Right": {
        "algorithm": "U R' U' R U2 R' U R",
        "alternatives": [
          "U2 R' F' U' F U2 R"
        ],
        "setup": "R' U' R U2 R' U R U'"
      },
      "Back Left": {
        "algorithm": "U r U' r' U' L U F L'",
        "alternatives": [],
        "setup": "L F' U' L' U r U r' U'"
      }
    }
  },
  {
    "case": 7,
    "name": "F2L - 7",
    "group": "Disconnected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "U' R U2 R' U' R U2 R'",
        "alternatives": [
          "M' U' M U2 r U' r'"
        ],
        "setup": "R U2 R' U R U2 R' U"
      },
      "Front Left": {
        "algorithm": "F U R U2 R' U F'",
        "alternatives": [
          "U' F U2 R U' R' U F'"
        ],
        "setup": "F U' R U2 R' U' F'"
      },
      "Back Right": {
        "algorithm": "r U2 R2 U' R2 U' r'",
        "alternatives": [
          "F R U R2 U' R F'"
        ],
        "setup": "r U R2 U R2 U2 r'"
      },
      "Back Left": {
        "algorithm": "U' L U2 L' U2 L U' L'",
        "alternatives": [
          "M U' M' U2 l U' l'"
        ],
        "setup": "L U L' U2 L U2 L' U"
      }
    }
  },
  {
    "case": 8,
    "name": "F2L - 8",
    "group": "Disconnected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "r' U2 R2 U R2 U r",
        "alternatives": [],
        "setup": "R' U2 R U' R' U2 R d'"
      },
      "Front Left": {
        "algorithm": "U L' U2 L U L' U2 L",
        "alternatives": [],
        "setup": "L' U2 L U' L' U2 L U'"
      },
      "Back Right": {
        "algorithm": "U R' U2 R U2 R' U R",
        "alternatives": [],
        "setup": "R' U2 R U' R' U2 R U'"
      },
      "Back Left": {
        "algorithm": "l' U2 L2 U L2 U l",
        "alternatives": [
          "f' L' U' L2 U L' f"
        ],
        "setup": "l' U' L2 U' L2 U2 l"
      }
    }
  },
  {
    "case": 9,
    "name": "F2L - 9",
    "group": "Disconnected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "U' R U' R' U F' U' F",
        "alternatives": [
          "F R U R' U' F' R U' R'"
        ],
        "setup": "F' U F U' R U R' U"
      },
      "Front Left": {
        "algorithm": "U L' U' L U' L' U' L",
        "alternatives": [
          "F2 U R U' R' F2"
        ],
        "setup": "L' U L U L' U L U'"
      },
      "Back Right": {
        "algorithm": "U R' U' R U' R' U' R",
        "alternatives": [],
        "setup": "R' U R U R' U R U'"
      },
      "Back Left": {
        "algorithm": "U' L U' L' U f' L' f",
        "alternatives": [],
        "setup": "L' U L U L' U L d'"
      }
    }
  },
  {
    "case": 10,
    "name": "F2L - 10",
    "group": "Disconnected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "U' R U R' U R U R'",
        "alternatives": [
          "U2 R U' R' U' R U R'"
        ],
        "setup": "R U' R' U' R U' R' U"
      },
      "Front Left": {
        "algorithm": "U L' U L U' F U F'",
        "alternatives": [
          "F U' R U R' U2 F'"
        ],
        "setup": "F U2 R U' R' U F'"
      },
      "Back Right": {
        "algorithm": "U R' U R U' f R f'",
        "alternatives": [
          "R2 U' F' U F R2"
        ],
        "setup": "R2 F' U' F U R2"
      },
      "Back Left": {
        "algorithm": "U' L U L' U L U L'",
        "alternatives": [
          "U2 L U' L' U' L U L'"
        ],
        "setup": "L U' L' U' L U' L' U"
      }
    }
  },
  {
    "case": 11,
    "name": "F2L - 11",
    "group": "Connected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "U' R U2 R' U F' U' F",
        "alternatives": [
          "F' U L' U2 L U2 F"
        ],
        "setup": "F' U F U' R U2 R' U"
      },
      "Front Left": {
        "algorithm": "L U2 L2 U' L2 U' L'",
        "alternatives": [
          "L' U L U' L' U L U2 L' U L"
        ],
        "setup": "L' U' L U2 L' U' L U L' U' L"
      },
      "Back Right": {
        "algorithm": "R U2 R2 U' R2 U' R'",
        "alternatives": [
          "R' U R U' R' U R U2 R' U R"
        ],
        "setup": "R' U' R U2 R' U' R U R' U' R"
      },
      "Back Left": {
        "algorithm": "U' L U2 L' U f' L' f",
        "alternatives": [],
        "setup": "f' L f U' L U2 L' U"
      }
    }
  },
  {
    "case": 12,
    "name": "F2L - 12",
    "group": "Connected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "R' U2 R2 U R2 U R",
        "alternatives": [
          "R U' R' U R U' R' U2 R U' R'"
        ],
        "setup": "R U R' U2 R U R' U' R U R'"
      },
      "Front Left": {
        "algorithm": "U L' U2 L U' F U F'",
        "alternatives": [],
        "setup": "F U' F' U L' U2 L U'"
      },
      "Back Right": {
        "algorithm": "U R' U2 R U' f R f'",
        "alternatives": [
          "f R' U R2 U' R2 f'"
        ],
        "setup": "f R' f' U R' U2 R U'"
      },
      "Back Left": {
        "algorithm": "L U' L' U L U' L' U2 L U' L'",
        "alternatives": [
          "L' U2 L2 U L2 U L"
        ],
        "setup": "L U L' U2 L U L' U' L U L'"
      }
    }
  },
  {
    "case": 13,
    "name": "F2L - 13",
    "group": "Connected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "M' U' R U R' U2 R U' r'",
        "alternatives": [
          "R U' R' U R' F R F' R U' R'"
        ],
        "setup": "r U R' U2 R U' R' U M"
      },
      "Front Left": {
        "algorithm": "U L' U L U' L' U' L",
        "alternatives": [],
        "setup": "L' U L U L' U' L U'"
      },
      "Back Right": {
        "algorithm": "U R' U R U' R' U' R",
        "alternatives": [],
        "setup": "R' U R U R' U' R U'"
      },
      "Back Left": {
        "algorithm": "U f' L f U' f' L' f",
        "alternatives": [],
        "setup": "L' U L U L' U' L d'"
      }
    }
  },
  {
    "case": 14,
    "name": "F2L - 14",
    "group": "Connected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "U' R U' R' U R U R'",
        "alternatives": [
          "U' R2 D R' U R D' R2"
        ],
        "setup": "R U' R' U' R U R' U"
      },
      "Front Left": {
        "algorithm": "M' U L' U' L U2 L' U l",
        "alternatives": [
          "L' U L U' L F' L' F L' U L"
        ],
        "setup": "L U' L' U' L U L' d"
      },
      "Back Right": {
        "algorithm": "U' f R' f' U f R f'",
        "alternatives": [],
        "setup": "R U' R' U' R U R' d"
      },
      "Back Left": {
        "algorithm": "U' L U' L' U L U L'",
        "alternatives": [],
        "setup": "L U' L' U' L U L' U"
      }
    }
  },
  {
    "case": 15,
    "name": "F2L - 15",
    "group": "Connected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "F' U L' U L U2 F",
        "alternatives": [
          "M U r U' r' U' M'",
          "U R' F R F' U R U R'",
          "R U R' U2 R U' R' U R U' R'"
        ],
        "setup": "R U R' U' R' D' R U R' D R"
      },
      "Front Left": {
        "algorithm": "L' U L U2 F U F'",
        "alternatives": [
          "F U2 R U R' U F'"
        ],
        "setup": "F U' F' U2 L' U' L"
      },
      "Back Right": {
        "algorithm": "R' U R U2 f R f'",
        "alternatives": [],
        "setup": "f R' f' U2 R' U' R"
      },
      "Back Left": {
        "algorithm": "M' U l U' l' U' M",
        "alternatives": [
          "L U L' U2 L U' L' U L U' L'"
        ],
        "setup": "L U L' U' L U L' U2 L U' L'"
      }
    }
  },
  {
    "case": 16,
    "name": "F2L - 16",
    "group": "Connected Pair - Standard",
    "slots": {
      "Front Right": {
        "algorithm": "F' U2 L' U' L U' F",
        "alternatives": [
          "R U' R' U2 F' U' F"
        ],
        "setup": "F' U F U2 R U R'"
      },
      "Front Left": {
        "algorithm": "F U' R U' R' U2 F'",
        "alternatives": [
          "M U' l' U l U M'",
          "U' L F' L' F U' L' U' L",
          "L' U' L U2 L' U L U' L' U L"
        ],
        "setup": "F U2 R U R' U F'"
      },
      "Back Right": {
        "algorithm": "M' U' r' U r U M",
        "alternatives": [
          "R' U' R U2 R' U R U' R' U R",
          "F R' F' R U2 R' U' R2 U' R'"
        ],
        "setup": "R' U' R U R' U' R U2 R' U R"
      },
      "Back Left": {
        "algorithm": "L U' L' U2 f' L' f",
        "alternatives": [
          "L2 F' L' F L' U2 L U' L'"
        ],
        "setup": "f' L f U2 L U L'"
      }
    }
  },
  {
    "case": 17,
    "name": "F2L - 17",
    "group": "Connected Pair - White Facing Up",
    "slots": {
      "Front Right": {
        "algorithm": "R U2 R' U' R U R'",
        "alternatives": [],
        "setup": "R U' R' U R U2 R'"
      },
      "Front Left": {
        "algorithm": "L F' L' F L' U L U' L' U L",
        "alternatives": [],
        "setup": "L' U' L U L' U' L F' L F L'"
      },
      "Back Right": {
        "algorithm": "R' U2 F R U R' U' F' R",
        "alternatives": [],
        "setup": "R' F U R U' R' F' U2 R"
      },
      "Back Left": {
        "algorithm": "L U2 L' U' L U L'",
        "alternatives": [],
        "setup": "L U' L' U L U2 L'"
      }
    }
  },
  {
    "case": 18,
    "name": "F2L - 18",
    "group": "Connected Pair - White Facing Up",
    "slots": {
      "Front Right": {
        "algorithm": "R' F R F' R U' R' U R U' R'",
        "alternatives": [],
        "setup": "R U R' U' R U R' F R' F' R"
      },
      "Front Left": {
        "algorithm": "L' U2 L U L' U' L",
        "alternatives": [],
        "setup": "L' U L U' L' U2 L"
      },
      "Back Right": {
        "algorithm": "R' U2 R U R' U' R",
        "alternatives": [],
        "setup": "R' U R U' R' U2 R"
      },
      "Back Left": {
        "algorithm": "U F U R U' R' F' L U L'",
        "alternatives": [
          "L U2 F' L' U' L U F L'"
        ],
        "setup": "L F' U' L' U L F U2 L'"
      }
    }
  },
  {
    "case": 19,
    "name": "F2L - 19",
    "group": "Disconnected Pair - White Facing Up",
    "slots": {
      "Front Right": {
        "algorithm": "U R U2 R' U R U' R'",
        "alternatives": [
          "U R U2 R2 F R F'"
        ],
        "setup": "R U R' U' R U2 R' U'"
      },
      "Front Left": {
        "algorithm": "U L' U L L F' L' F L' U L",
        "alternatives": [],
        "setup": "L' U' L F' L F L2 U' L U'"
      },
      "Back Right": {
        "algorithm": "U R' F' U2 F R U R' U' R",
        "alternatives": [
          "U2 f R2 U R2 U' R f'"
        ],
        "setup": "R' U R U' R' F' U2 F R U'"
      },
      "Back Left": {
        "algorithm": "U L U2 L' U L U' L'",
        "alternatives": [
          "L U' L' U L U' L' U L U L'"
        ],
        "setup": "L U L' U' L U2 L' U'"
      }
    }
  },
  {
    "case": 20,
    "name": "F2L - 20",
    "group": "Disconnected Pair - White Facing Up",
    "slots": {
      "Front Right": {
        "algorithm": "U' R U' R' R' F R F' R U' R'",
        "alternatives": [],
        "setup": "R U R' F R' F' R2 U R' U"
      },
      "Front Left": {
        "algorithm": "U' L' U2 L U' L' U L",
        "alternatives": [
          "L' U L U' L' U L U' L' U' L"
        ],
        "setup": "L' U' L U L' U2 L U"
      },
      "Back Right": {
        "algorithm": "U' R' U2 R U' R' U R",
        "alternatives": [
          "R' U R U' R' U R U' R' U' R"
        ],
        "setup": "R' U' R U R' U2 R U"
      },
      "Back Left": {
        "algorithm": "U' L F U2 F' L' U' L U L'",
        "alternatives": [],
        "setup": "R' U' R U R' U2 R d"
      }
    }
  },
  {
    "case": 21,
    "name": "F2L - 21",
    "group": "Disconnected Pair - White Facing Up",
    "slots": {
      "Front Right": {
        "algorithm": "U2 R U R' U R U' R'",
        "alternatives": [
          "R U' R' U2 R U R'",
          "R B U2 B' R'"
        ],
        "setup": "R U R' U' R U' R' U2"
      },
      "Front Left": {
        "algorithm": "F R U2 R' F'",
        "alternatives": [
          "l' U l U2 l' U' l"
        ],
        "setup": "l' U l U2 l' U' l"
      },
      "Back Right": {
        "algorithm": "r' U r U2 r' U' r",
        "alternatives": [],
        "setup": "r' U r U2 r' U' r"
      },
      "Back Left": {
        "algorithm": "U2 L U L' U L U' L'",
        "alternatives": [
          "L U' L' U2 L U L'",
          "L F U2 F' L'"
        ],
        "setup": "L U' L' U2 L U L'"
      }
    }
  },
  {
    "case": 22,
    "name": "F2L - 22",
    "group": "Disconnected Pair - White Facing Up",
    "slots": {
      "Front Right": {
        "algorithm": "r U' r' U2 r U r'",
        "alternatives": [
          "F' L' U2 L F"
        ],
        "setup": "r U' r' U2 r U r'"
      },
      "Front Left": {
        "algorithm": "U2 L' U' L U' L' U L",
        "alternatives": [
          "L' U L U2 L' U' L",
          "r' U' F2 U r"
        ],
        "setup": "L' U L U2 L' U' L"
      },
      "Back Right": {
        "algorithm": "U2 R' U' R U' R' U R",
        "alternatives": [
          "R' U R U2 R' U' R",
          "R' F' U2 F R"
        ],
        "setup": "R' U R U2 R' U' R"
      },
      "Back Left": {
        "algorithm": "f' U' L2 U f",
        "alternatives": [
          "l U' l' U2 l U l'"
        ],
        "setup": "l U' l' U2 l U l'"
      }
    }
  },
  {
    "case": 23,
    "name": "F2L - 23",
    "group": "Connected Pair - White Facing Up",
    "slots": {
      "Front Right": {
        "algorithm": "U R U' R' U' R U' R' U R U' R'",
        "alternatives": [
          "R U R' U2 R U R' U' R U R'",
          "R U' R2 D' R U2 R' D R"
        ],
        "setup": "R U R' U' R U R' U R U R' U'"
      },
      "Front Left": {
        "algorithm": "F' U' L' U L F L' U L",
        "alternatives": [
          "F U' R U R' U R U2 R' F'",
          "U' F R U' R' F' L' U' L"
        ],
        "setup": "L' U' L F' L' U' L U F"
      },
      "Back Right": {
        "algorithm": "U R' F R' F' R2 U' R' U R",
        "alternatives": [
          "R' F' U' F U2 R U' R' U' R",
          "U R' U' F' U F R U' R' U R",
          "U2 F' U' L' U L F U R' U2 R"
        ],
        "setup": "R' U' R U R2 F R F' R U'"
      },
      "Back Left": {
        "algorithm": "U L U' L' U' L U' L' U L U' L'",
        "alternatives": [
          "L U L' U2 L U L' U' L U L'",
          "L' U' L U' L' U2 L2 U2 L'"
        ],
        "setup": "L U' L' U L U' L' U2 L U' L'"
      }
    }
  },
  {
    "case": 24,
    "name": "F2L - 24",
    "group": "Connected Pair - White Facing Up",
    "slots": {
      "Front Right": {
        "algorithm": "F U R U' R' F' R U' R'",
        "alternatives": [
          "U' R U R2 F R F' R U' R'"
        ],
        "setup": "R U R' F R U R' U' F'"
      },
      "Front Left": {
        "algorithm": "U' L' U L U L' U L U' L' U L",
        "alternatives": [
          "L' U L U L' U' L U2 L' U' L",
          "F U' R U2 R' U R U2 R' F'"
        ],
        "setup": "L' U L U r U' r' F U"
      },
      "Back Right": {
        "algorithm": "R' U' R U2 R' U' R U R' U' R",
        "alternatives": [
          "U2 R2 U2 R U R' U R2",
          "R U R' U R U2 R2 U2 R",
          "U' R' U R U R' U R U' R' U R"
        ],
        "setup": "R' U R U' R' U R U2 R' U R"
      },
      "Back Left": {
        "algorithm": "U2 r U R' U R U2 B r'",
        "alternatives": [
          "U2 F U R U' R' F' U2 L U' L'"
        ],
        "setup": "L2 F' L' F2 U' F' L' U2"
      }
    }
  },
  {
    "case": 25,
    "name": "F2L - 25",
    "group": "Slotted Corner",
    "slots": {
      "Front Right": {
        "algorithm": "U' R' F R F' R U R'",
        "alternatives": [
          "R' F' R U R U' R' F",
          "U' F' R U R' U' R' F R",
          "U' F' U F U R U' R'"
        ],
        "setup": "R U' R' F R' F' R U"
      },
      "Front Left": {
        "algorithm": "U' L' U L F' L F L'",
        "alternatives": [],
        "setup": "r U' r' F L' U' L U"
      },
      "Back Right": {
        "algorithm": "U' R' U M U' R U M'",
        "alternatives": [
          "R' S' R U' R' S R",
          "F' L2 u' L' u L2 F"
        ],
        "setup": "M U' R' U M' U' R U"
      },
      "Back Left": {
        "algorithm": "L U' L' U' L U' L' U L U L'",
        "alternatives": [
          "R D' R' U' R D R' L U L'",
          "L' U' L' U' L' U L U L"
        ],
        "setup": "L U' L' R D' R' U R D R'"
      }
    }
  },
  {
    "case": 26,
    "name": "F2L - 26",
    "group": "Slotted Corner",
    "slots": {
      "Front Right": {
        "algorithm": "U R U' R' F R' F' R",
        "alternatives": [
          "R S' R' U R S R'"
        ],
        "setup": "R' F R F' R U R' U'"
      },
      "Front Left": {
        "algorithm": "r U r' U' r' F r F'",
        "alternatives": [
          "U L F' L' F L' U' L"
        ],
        "setup": "F r' F' r U r U' r'"
      },
      "Back Right": {
        "algorithm": "U f R f' U' R' U' R",
        "alternatives": [
          "R' U R U R' U R U' R' U' R",
          "R U R U R U' R' U' R'"
        ],
        "setup": "R' U R U R' U' R U' R' U' R"
      },
      "Back Left": {
        "algorithm": "L S L' U L S' L'",
        "alternatives": [
          "F R2 u R u' R2 F'",
          "U L U' M U L' U' M'"
        ],
        "setup": "L S L' U' L S' L'"
      }
    }
  },
  {
    "case": 27,
    "name": "F2L - 27",
    "group": "Slotted Corner",
    "slots": {
      "Front Right": {
        "algorithm": "R U' R' U R U' R'",
        "alternatives": [
          "F' U' F U2 R U' R'"
        ],
        "setup": "R U R' U' R U R'"
      },
      "Front Left": {
        "algorithm": "L' U' L U F' r U r'",
        "alternatives": [
          "U' F R U2 R' U F'"
        ],
        "setup": "r U' r' F U' L' U L"
      },
      "Back Right": {
        "algorithm": "R' U2 R' F R F' R",
        "alternatives": [
          "R' U' R U r' U' R U M'"
        ],
        "setup": "R' F R' F' R U2 R"
      },
      "Back Left": {
        "algorithm": "L U' L' U L U' L'",
        "alternatives": [],
        "setup": "L U L' U' L U L'"
      }
    }
  },
  {
    "case": 28,
    "name": "F2L - 28",
    "group": "Slotted Corner",
    "slots": {
      "Front Right": {
        "algorithm": "R U R' U' F R' F' R",
        "alternatives": [],
        "setup": "R' F R F' U R U' R'"
      },
      "Front Left": {
        "algorithm": "L' U L U' L' U L",
        "alternatives": [
          "L' U L2 F' L' F"
        ],
        "setup": "L' U' L U L' U' L"
      },
      "Back Right": {
        "algorithm": "R' U R U' R' U R",
        "alternatives": [],
        "setup": "R' U' R U R' U' R"
      },
      "Back Left": {
        "algorithm": "L U2 L F' L' F L'",
        "alternatives": [
          "L U L' U' l U L' U' M'"
        ],
        "setup": "L F' L F L' U2 L'"
      }
    }
  },
  {
    "case": 29,
    "name": "F2L - 29",
    "group": "Slotted Corner",
    "slots": {
      "Front Right": {
        "algorithm": "R' F R F' U R U' R'",
        "alternatives": [
          "R' F R F' R' F R F'"
        ],
        "setup": "R U R' U' F R' F' R"
      },
      "Front Left": {
        "algorithm": "L' U' L U L' U' L",
        "alternatives": [
          "U L' U2 L U2 L' U' L"
        ],
        "setup": "L' U L U' L' U L"
      },
      "Back Right": {
        "algorithm": "R' U' R U R' U' R",
        "alternatives": [
          "U R' U2 R U2 R' U' R"
        ],
        "setup": "R' U R U' R' U R"
      },
      "Back Left": {
        "algorithm": "U2 L U' L' f' L' f",
        "alternatives": [
          "f' L' f U f' L' f"
        ],
        "setup": "f' L f L U L' U2"
      }
    }
  },
  {
    "case": 30,
    "name": "F2L - 30",
    "group": "Slotted Corner",
    "slots": {
      "Front Right": {
        "algorithm": "R U R' U' R U R'",
        "alternatives": [
          "U' F R' F' R2 U R'",
          "U' R U2 R' U2 R U R'"
        ],
        "setup": "R U' R' U R U' R'"
      },
      "Front Left": {
        "algorithm": "L F' L' F U' L' U L",
        "alternatives": [
          "U' F U' R U2 R' F'"
        ],
        "setup": "L' U' L U F' L F L'"
      },
      "Back Right": {
        "algorithm": "U2 R' U R f R f'",
        "alternatives": [
          "f R f' U' f R f'"
        ],
        "setup": "f R' f' U f R' f'"
      },
      "Back Left": {
        "algorithm": "L U L' U' L U L'",
        "alternatives": [
          "U' L U2 L' U2 L U L'"
        ],
        "setup": "L U' L' U L U' L'"
      }
    }
  },
  {
    "case": 31,
    "name": "F2L - 31",
    "group": "Slotted Edge",
    "slots": {
      "Front Right": {
        "algorithm": "U' R' F R F' R U' R'",
        "alternatives": [
          "R U' R' U y' R' U R",
          "F' U F R U2 R'"
        ],
        "setup": "R U R' F R' F' R U"
      },
      "Front Left": {
        "algorithm": "U L F' L' F L' U L",
        "alternatives": [
          "L' U L U' y L U' L'",
          "L' U L F U2 F'"
        ],
        "setup": "L' U' L F' L F L' U'"
      },
      "Back Right": {
        "algorithm": "R' U R' F R F' R",
        "alternatives": [
          "R' U R f R2 f'"
        ],
        "setup": "R' F R' F' R U' R"
      },
      "Back Left": {
        "algorithm": "L U' L F' L' F L'",
        "alternatives": [
          "f' L f U' L U' L'"
        ],
        "setup": "L F' L F L' U L'"
      }
    }
  },
  {
    "case": 32,
    "name": "F2L - 32",
    "group": "Slotted Edge",
    "slots": {
      "Front Right": {
        "algorithm": "U R U' R' U R U' R' U R U' R'",
        "alternatives": [
          "R U R' U' R U R' U' R U R'",
          "R2 U R2 U R2 U2 R2",
          "U' F R' F' R U' R U R'"
        ],
        "setup": "R U R' U' R U R' U' R U R' U'"
      },
      "Front Left": {
        "algorithm": "U' L' U L U' L' U L U' L' U L",
        "alternatives": [
          "L' U' L U L' U' L U L' U' L",
          "U2 F U' R U R' U F'"
        ],
        "setup": "L' U' L U L' U' L U L' U' L U"
      },
      "Back Right": {
        "algorithm": "U' R' U R U' R' U R U' R' U R",
        "alternatives": [
          "R' U' R U R' U' R U R' U' R",
          "R2 U' R2 U' R2 U2 R2"
        ],
        "setup": "R' U' R U R' U' R U R' U' R U"
      },
      "Back Left": {
        "algorithm": "U L U' L' U L U' L' U L U' L'",
        "alternatives": [
          "L U L' U' L U L' U' L U L'",
          "L2 U L2 U L2 U2 L2"
        ],
        "setup": "L U' L' U L U' L' U L U' L'"
      }
    }
  },
  {
    "case": 33,
    "name": "F2L - 33",
    "group": "Slotted Edge",
    "slots": {
      "Front Right": {
        "algorithm": "U' R U' R' U2 R U' R'",
        "alternatives": [],
        "setup": "R U R' U2 R U R' U"
      },
      "Front Left": {
        "algorithm": "R' D R U' R' D' R",
        "alternatives": [
          "U' L' U' L U2 L' U' L",
          "U L' U2 L U' L' U' L"
        ],
        "setup": "R' D R U R' D' R"
      },
      "Back Right": {
        "algorithm": "U' R D R' U R D' R'",
        "alternatives": [
          "U' R' U' R U2 R' U' R",
          "U R' U2 R U' R' U' R"
        ],
        "setup": "R D R' U' R D' R' U"
      },
      "Back Left": {
        "algorithm": "U' L U' L' U2 L U' L'",
        "alternatives": [
          "D' R D R' U R D' R' D"
        ],
        "setup": "L U L' U2 L U L' U"
      }
    }
  },
  {
    "case": 34,
    "name": "F2L - 34",
    "group": "Slotted Edge",
    "slots": {
      "Front Right": {
        "algorithm": "U R U R' U2 R U R'",
        "alternatives": [
          "U' R U2 R' U R U R'",
          "U R' D' R U' R' D R"
        ],
        "setup": "R U' R' U2 R U' R' U'"
      },
      "Front Left": {
        "algorithm": "U L' U L U2 L' U L",
        "alternatives": [],
        "setup": "L' U2 L U' L' U' L U'"
      },
      "Back Right": {
        "algorithm": "U R' U R U2 R' U R",
        "alternatives": [
          "U f R2 U R2 U' f'",
          "U R2 F R F' R U' R' U R"
        ],
        "setup": "R' U2 R U' R' U' R U'"
      },
      "Back Left": {
        "algorithm": "U L U L' U2 L U L'",
        "alternatives": [
          "U L' D' L U' L' D L",
          "U' L U2 L' U L U L'",
          "U2 R D' R' U' R D R'"
        ],
        "setup": "L U' L' U2 L U' L' U'"
      }
    }
  },
  {
    "case": 35,
    "name": "F2L - 35",
    "group": "Slotted Edge",
    "slots": {
      "Front Right": {
        "algorithm": "U' R U R' U F' U' F",
        "alternatives": [
          "U2 R U R' F R' F' R"
        ],
        "setup": "F' U F U' R U' R' U"
      },
      "Front Left": {
        "algorithm": "U' F R' F R F' U F'",
        "alternatives": [
          "U2 L F' L' F U2 L' U' L"
        ],
        "setup": "L' U L U2 F' L F L' U2"
      },
      "Back Right": {
        "algorithm": "U' f R f' U R' U' R",
        "alternatives": [
          "R' F R' F' R U R U' R' U' R"
        ],
        "setup": "R' U R U' f R' f' U"
      },
      "Back Left": {
        "algorithm": "U' L U L' U f' L' f",
        "alternatives": [
          "U2 L U L' U' L F U F' L'"
        ],
        "setup": "L F U' F' L' U L U' L' U2"
      }
    }
  },
  {
    "case": 36,
    "name": "F2L - 36",
    "group": "Slotted Edge",
    "slots": {
      "Front Right": {
        "algorithm": "U F' U' F U' R U R'",
        "alternatives": [
          "U2 R' F R F' U2 R U R'"
        ],
        "setup": "R U' R' U F' U F U'"
      },
      "Front Left": {
        "algorithm": "U2 L' U' L F' L F L'",
        "alternatives": [
          "U L' U' L U' F U F'",
          "U2 L' U L U F U F'"
        ],
        "setup": "F U' F' U' L' U' L U2"
      },
      "Back Right": {
        "algorithm": "U R' U' R U' f R f'",
        "alternatives": [
          "U2 R' U' R U R' F' U' F R"
        ],
        "setup": "R' F' U F R U' R' U R U2"
      },
      "Back Left": {
        "algorithm": "U f' L' f U' L U L'",
        "alternatives": [
          "U2 f' L' f U L U' L'",
          "L F' L F L' U' L' U L U L'"
        ],
        "setup": "L U' L' U f' L f U'"
      }
    }
  },
  {
    "case": 37,
    "name": "F2L - 37",
    "group": "Slotted Corner & Edge",
    "slots": {
      "Front Right": {
        "algorithm": "R2 U2 F R2 F' U2 R' U R'",
        "alternatives": [
          "R' F R F' R U' R' U R U' R' U2 R U' R'",
          "R U2 R' U R U2 R' U F' U' F"
        ],
        "setup": "R U' R U2 F R2 F' U2 R2"
      },
      "Front Left": {
        "algorithm": "L2 U2 F' L2 F U2 L U' L",
        "alternatives": [
          "L' U2 L U' L' U2 L U' F U F'",
          "R' F R L' U' L U' R' F R L' U' L"
        ],
        "setup": "L' U L' U2 F' L2 F U2 L2"
      },
      "Back Right": {
        "algorithm": "R' U R r U2 R2 U' R2 U' r'",
        "alternatives": [
          "R' U2 R U' R' U2 R U' f R f'"
        ],
        "setup": "r U R2 U R2 U2 r' R' U' R"
      },
      "Back Left": {
        "algorithm": "L U' L' l' U2 L2 U L2 U l",
        "alternatives": [
          "f' L f U' L U2 L' U2 L U' L'",
          "L U2 L' U L U2 L' U f' L' f"
        ],
        "setup": "l' U' L2 U' L2 U2 l L U L'"
      }
    }
  },
  {
    "case": 38,
    "name": "F2L - 38",
    "group": "Slotted Corner & Edge",
    "slots": {
      "Front Right": {
        "algorithm": "R U' R' U' R U R' U2 R U' R'",
        "alternatives": [
          "R U R' U' R U2 R' U' R U R'",
          "R2 U2 R' U' R U' R' U2 R'"
        ],
        "setup": "R U R' U2 R U' R' U R U R'"
      },
      "Front Left": {
        "algorithm": "L' U L U' L' U2 L U' L' U L",
        "alternatives": [
          "F R U2 R' U' R U R' U2 F'",
          "L' U2 L' U' L U' L' U2 L2"
        ],
        "setup": "L' U' L U L' U2 L U L' U' L"
      },
      "Back Right": {
        "algorithm": "R' U' R U2 R' U R U' R' U' R",
        "alternatives": [
          "R' U R U' R' U2 R U' R' U R",
          "R' U2 R' U' R U' R' U2 R2"
        ],
        "setup": "R' U R U R' U' R U2 R' U R"
      },
      "Back Left": {
        "algorithm": "L U L' U' L U2 L' U' L U L'",
        "alternatives": [
          "L U' L' U' L U L' U2 L U' L'",
          "L2 U2 L' U' L U' L' U2 L'"
        ],
        "setup": "L U' L' U L U2 L' U L U' L'"
      }
    }
  },
  {
    "case": 39,
    "name": "F2L - 39",
    "group": "Slotted Corner & Edge",
    "slots": {
      "Front Right": {
        "algorithm": "R U' R' U R U2 R' U R U' R'",
        "alternatives": [
          "R U R' U2 R U' R' U R U R'",
          "R U2 R' U R U' R' U R U R'",
          "R U2 R U R' U R U2 R2"
        ],
        "setup": "R U R' U' R U2 R' U' R U R'"
      },
      "Front Left": {
        "algorithm": "L' U' L U L' U2 L U L' U' L",
        "alternatives": [
          "L' U L U L' U' L U2 L' U L",
          "F' L F L2 U2 L U L' U' L",
          "F U2 R U' R' U R U2 R' F'"
        ],
        "setup": "L' U' L U2 L' U L U' L' U' L"
      },
      "Back Right": {
        "algorithm": "R' U' R U R' U2 R U R' U' R",
        "alternatives": [
          "R' U R U R' U' R U2 R' U R",
          "R2 U2 R U R' U R U2 R"
        ],
        "setup": "R' U R U' R' U2 R U' R' U R"
      },
      "Back Left": {
        "algorithm": "L U L' U2 L U' L' U L U L'",
        "alternatives": [
          "L U' L' U L U2 L' U L U' L'",
          "L U2 L' U L U' L' U L U L'",
          "L U2 L U L' U L U2 L2"
        ],
        "setup": "L U' L' U' L U L' U2 L U' L'"
      }
    }
  },
  {
    "case": 40,
    "name": "F2L - 40",
    "group": "Slotted Corner & Edge",
    "slots": {
      "Front Right": {
        "algorithm": "r U' r' U2 r U r' R U R'",
        "alternatives": [
          "F' L' U2 L F R U R'",
          "R U' R' F R U R' U' F' R U' R'"
        ],
        "setup": "R U' R' r U' r' U2 r U r'"
      },
      "Front Left": {
        "algorithm": "L' U L F R U2 R' F'",
        "alternatives": [
          "L' U L R' F R U2 R' F' R",
          "L' U L l' U l U2 l' U' l"
        ],
        "setup": "F R U2 R' F' L' U' L"
      },
      "Back Right": {
        "algorithm": "R' U R r' U r U2 r' U' r",
        "alternatives": [
          "R' U R f U R2 U' f'",
          "R2 F' U' F U R U' R"
        ],
        "setup": "r' U r U2 r' U' r R' U' R"
      },
      "Back Left": {
        "algorithm": "l U' l' U2 l U l' L U L'",
        "alternatives": [
          "f' L f U2 L U L' U L U' L'",
          "f' L f L F U2 F' L'"
        ],
        "setup": "L U' L' l U' l' U2 l U l'"
      }
    }
  },
  {
    "case": 41,
    "name": "F2L - 41",
    "group": "Slotted Corner & Edge",
    "slots": {
      "Front Right": {
        "algorithm": "R U' R' r U' r' U2 r U r'",
        "alternatives": [
          "R U' R' F' L' U2 L F"
        ],
        "setup": "r U' r' U2 r U r' R U R'"
      },
      "Front Left": {
        "algorithm": "l' U l U2 l' U' l L' U' L",
        "alternatives": [
          "F R U2 R' F' L' U' L",
          "R' F R U2 R' F' R L' U' L"
        ],
        "setup": "L' U L l' U l U2 l' U' l"
      },
      "Back Right": {
        "algorithm": "r' U r U2 r' U' r R' U' R",
        "alternatives": [
          "R' U R' U' F' U F R2",
          "f R' f' U2 R' U' R U' R' U R"
        ],
        "setup": "R' U R r' U r U2 r' U' r"
      },
      "Back Left": {
        "algorithm": "f' L f U' L U L' U L U L'",
        "alternatives": [
          "L2 F U F' U' L' U L'",
          "L F U2 F' L' f' L' f"
        ],
        "setup": "L U' L U F U' F' L2"
      }
    }
  }
];

export function getCaseByNumber(caseNo: number): F2LCase {
  return F2L_CASES.find(c => c.case === caseNo) || F2L_CASES[0];
}
