// Chess puzzles: find the move that forces checkmate. Made for MTH by our own rules engine, apart from four patterns every
// beginner learns. tests/games-chess-rules.test.ts proves that each has exactly one right first move.

export interface Puzzle {
  id: string;
  title: string;
  fen: string;
  mateIn: 1 | 2;
  hint: string;
}

export const PUZZLES: Puzzle[] = [
  { id: "back-row", title: "The back row", fen: "6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1", mateIn: 1, hint: "The black king is shut in behind its own pawns." },
  { id: "smothered", title: "No room to breathe", fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", mateIn: 1, hint: "Only one piece can jump over others." },
  { id: "early-queen", title: "The weak pawn", fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", mateIn: 1, hint: "Which pawn is guarded only by the king?" },
  { id: "fast-finish", title: "The fastest finish", fen: "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2", mateIn: 1, hint: "You are Black. White has opened a line to the king." },
  { id: "long-file", title: "Straight down the file", fen: "1k6/pp6/R7/1p3P2/3Q1p2/8/3Pr3/2K5 w - - 0 30", mateIn: 1, hint: "Use the open file." },
  { id: "side-step", title: "Not everything you can take", fen: "7k/2r2Rpp/8/7P/4pp2/4N3/8/B6K w - - 0 30", mateIn: 1, hint: "Leave the black rook alone and look at the king." },
  { id: "bishop-help", title: "The bishop's net", fen: "7k/p5pp/3Q3B/8/2p1q3/2p2N2/6K1/1r6 w - - 0 30", mateIn: 1, hint: "Where can the king not go?" },
  { id: "corner", title: "Far corner", fen: "3rk3/3ppp2/8/8/2pP3Q/5p2/3P4/3R2K1 w - - 0 30", mateIn: 1, hint: "The queen can travel the whole board in one move." },
  { id: "other-side", title: "Look at the other side", fen: "6k1/6pp/8/2n2p1B/PQ2r3/1pPp4/8/6K1 w - - 0 30", mateIn: 2, hint: "The king has no way off the back row." },
  { id: "deflect", title: "Push it out of the way", fen: "1k6/pp3R2/2pr2p1/8/7Q/6P1/7P/1K6 w - - 0 30", mateIn: 2, hint: "Start with a check along the back row." },
  { id: "close-up", title: "Close to the king", fen: "1k6/p1p3N1/QP6/8/2p5/3p2p1/P2b2K1/r7 w - - 0 30", mateIn: 2, hint: "Your pawn guards an important square." },
  { id: "crowded", title: "A crowded corner", fen: "5k2/4ppp1/Q5q1/N6p/7p/2rB3p/8/1K6 w - - 0 30", mateIn: 2, hint: "Check first, and see what has to step in between." },
  { id: "rook-first", title: "Rook or queen?", fen: "2k5/1ppp1r2/8/4p1R1/1P6/2pQ4/3P4/2K5 w - - 0 30", mateIn: 2, hint: "One piece opens the door for the other." },
  { id: "discover", title: "Step aside", fen: "1kN1Q3/pp6/5p2/P4pp1/1b6/2P5/6r1/1K6 w - - 0 30", mateIn: 2, hint: "Move one piece so that another one gives check." },
  { id: "promote", title: "One step from the end", fen: "2k5/1pp2P2/8/3r2p1/3Q3p/5P2/8/2R3K1 w - - 0 30", mateIn: 2, hint: "A pawn can become a much stronger piece." },
  { id: "two-rooks", title: "Rooks working together", fen: "6k1/4Rppp/P6p/2R5/q1p5/P3p3/5PK1/8 w - - 0 30", mateIn: 2, hint: "Your rooks are strongest on the last rows." },
  { id: "long-way", title: "The long way round", fen: "7k/6pp/2P5/3P4/1Qn2r2/3p2B1/8/2K5 w - - 0 30", mateIn: 2, hint: "Black can only put pieces in the way for so long." },
];
