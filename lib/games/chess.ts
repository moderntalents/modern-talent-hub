// The rules of chess. Pure functions with no imports, so the server (which decides every move), the board in the browser,
// the practice opponent, the puzzles and the tests all use the same code.
//
// Squares are numbered 0-63: a8 = 0, h8 = 7, a1 = 56, h1 = 63. White pieces are capital letters, black are small.

export type Side = "w" | "b";
export interface Position {
  board: (string | null)[];
  turn: Side;
  /** Which castles are still allowed: any of K, Q (white) and k, q (black). */
  castling: string;
  /** The square a pawn may capture "en passant" on, or null. */
  ep: number | null;
  halfmove: number;
  fullmove: number;
}
export interface Move {
  from: number;
  to: number;
  promotion?: "q" | "r" | "b" | "n";
}

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const sideOf = (piece: string): Side => (piece < "a" ? "w" : "b");
export const other = (side: Side): Side => (side === "w" ? "b" : "w");
export const squareName = (i: number) => "abcdefgh"[i & 7] + (8 - (i >> 3));
export function squareIndex(name: string): number | null {
  return /^[a-h][1-8]$/.test(name) ? "abcdefgh".indexOf(name[0]) + (8 - Number(name[1])) * 8 : null;
}

export function parseFen(fen: string): Position {
  const [rows, turn, castling, ep, half, full] = fen.split(" ");
  const board: (string | null)[] = [];
  for (const c of rows) {
    if (c === "/") continue;
    if (c >= "1" && c <= "8") for (let n = Number(c); n > 0; n--) board.push(null);
    else board.push(c);
  }
  if (board.length !== 64) throw new Error("Not a chess position");
  return {
    board,
    turn: turn === "b" ? "b" : "w",
    castling: !castling || castling === "-" ? "" : castling,
    ep: ep ? squareIndex(ep) : null,
    halfmove: Number(half ?? 0),
    fullmove: Number(full ?? 1),
  };
}

export function toFen(p: Position): string {
  let rows = "";
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const piece = p.board[r * 8 + f];
      if (!piece) empty++;
      else {
        rows += (empty || "") + piece;
        empty = 0;
      }
    }
    rows += (empty || "") + (r < 7 ? "/" : "");
  }
  return `${rows} ${p.turn} ${p.castling || "-"} ${p.ep === null ? "-" : squareName(p.ep)} ${p.halfmove} ${p.fullmove}`;
}

const DIAGONAL = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const STRAIGHT = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const ALL_WAYS = [...DIAGONAL, ...STRAIGHT];
const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];

/** The square `dr` rows down and `df` files right, or -1 if that is off the board. */
function step(from: number, dr: number, df: number): number {
  const r = (from >> 3) + dr;
  const f = (from & 7) + df;
  return r >= 0 && r < 8 && f >= 0 && f < 8 ? r * 8 + f : -1;
}

export function isAttacked(board: (string | null)[], square: number, by: Side): boolean {
  const own = (c: string) => (by === "w" ? c.toUpperCase() : c);
  // A white pawn attacks upwards (towards row 0), so it stands one row below the square.
  const pawnRow = by === "w" ? 1 : -1;
  for (const df of [-1, 1]) {
    const s = step(square, pawnRow, df);
    if (s >= 0 && board[s] === own("p")) return true;
  }
  for (const [dr, df] of KNIGHT) {
    const s = step(square, dr, df);
    if (s >= 0 && board[s] === own("n")) return true;
  }
  for (const ways of [DIAGONAL, STRAIGHT]) {
    const slider = own(ways === DIAGONAL ? "b" : "r");
    for (const [dr, df] of ways) {
      let s = step(square, dr, df);
      if (s >= 0 && board[s] === own("k")) return true;
      while (s >= 0) {
        const piece = board[s];
        if (piece) {
          if (piece === slider || piece === own("q")) return true;
          break;
        }
        s = step(s, dr, df);
      }
    }
  }
  return false;
}

const kingSquare = (board: (string | null)[], side: Side) => board.indexOf(side === "w" ? "K" : "k");
export const inCheck = (p: Position, side: Side = p.turn) => isAttacked(p.board, kingSquare(p.board, side), other(side));

/** Plays a move without asking whether it is allowed. Use `play` for anything that came from a person. */
export function apply(p: Position, m: Move): Position {
  const board = p.board.slice();
  const piece = board[m.from]!;
  const kind = piece.toLowerCase();
  const white = p.turn === "w";
  const captured = board[m.to];
  board[m.from] = null;
  board[m.to] = m.promotion ? (white ? m.promotion.toUpperCase() : m.promotion) : piece;
  if (kind === "p" && m.to === p.ep) board[m.to + (white ? 8 : -8)] = null;
  if (kind === "k" && Math.abs(m.to - m.from) === 2) {
    const kingSide = m.to > m.from;
    const rook = kingSide ? m.from + 3 : m.from - 4;
    board[kingSide ? m.from + 1 : m.from - 1] = board[rook];
    board[rook] = null;
  }
  let castling = p.castling;
  const lose = (rights: string) => (castling = [...castling].filter((c) => !rights.includes(c)).join(""));
  if (castling) {
    if (kind === "k") lose(white ? "KQ" : "kq");
    for (const s of [m.from, m.to]) {
      if (s === 63) lose("K");
      if (s === 56) lose("Q");
      if (s === 7) lose("k");
      if (s === 0) lose("q");
    }
  }
  return {
    board,
    turn: other(p.turn),
    castling,
    ep: kind === "p" && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : null,
    halfmove: kind === "p" || captured ? 0 : p.halfmove + 1,
    fullmove: p.fullmove + (white ? 0 : 1),
  };
}

function pseudoMoves(p: Position): Move[] {
  const out: Move[] = [];
  const white = p.turn === "w";
  for (let from = 0; from < 64; from++) {
    const piece = p.board[from];
    if (!piece || sideOf(piece) !== p.turn) continue;
    const kind = piece.toLowerCase();
    const add = (to: number) => {
      const target = p.board[to];
      if (target && sideOf(target) === p.turn) return false;
      out.push({ from, to });
      return !target;
    };
    if (kind === "p") {
      const up = white ? -1 : 1;
      const row = from >> 3;
      const push = (to: number) => {
        if (to >> 3 === (white ? 0 : 7)) for (const promotion of ["q", "r", "b", "n"] as const) out.push({ from, to, promotion });
        else out.push({ from, to });
      };
      const one = step(from, up, 0);
      if (one >= 0 && !p.board[one]) {
        push(one);
        const two = step(from, up * 2, 0);
        if (row === (white ? 6 : 1) && !p.board[two]) out.push({ from, to: two });
      }
      for (const df of [-1, 1]) {
        const to = step(from, up, df);
        if (to < 0) continue;
        const target = p.board[to];
        if ((target && sideOf(target) !== p.turn) || to === p.ep) push(to);
      }
    } else if (kind === "n" || kind === "k") {
      for (const [dr, df] of kind === "n" ? KNIGHT : ALL_WAYS) {
        const to = step(from, dr, df);
        if (to >= 0) add(to);
      }
      if (kind === "k") {
        const home = white ? 60 : 4;
        const enemy = other(p.turn);
        const rook = white ? "R" : "r";
        if (from === home && !isAttacked(p.board, home, enemy)) {
          if (p.castling.includes(white ? "K" : "k") && p.board[home + 3] === rook && !p.board[home + 1] && !p.board[home + 2] && !isAttacked(p.board, home + 1, enemy)) out.push({ from, to: home + 2 });
          if (p.castling.includes(white ? "Q" : "q") && p.board[home - 4] === rook && !p.board[home - 1] && !p.board[home - 2] && !p.board[home - 3] && !isAttacked(p.board, home - 1, enemy)) out.push({ from, to: home - 2 });
        }
      }
    } else {
      for (const [dr, df] of kind === "b" ? DIAGONAL : kind === "r" ? STRAIGHT : ALL_WAYS) {
        let to = step(from, dr, df);
        while (to >= 0 && add(to)) to = step(to, dr, df);
      }
    }
  }
  return out;
}

/** Every move allowed by the rules, for the side whose turn it is. */
export function legalMoves(p: Position): Move[] {
  return pseudoMoves(p).filter((m) => !inCheck(apply(p, m), p.turn));
}

const sameMove = (a: Move, b: Move) => a.from === b.from && a.to === b.to && a.promotion === b.promotion;

/** The position after a move, or null if the rules don't allow it. */
export function play(p: Position, m: Move): Position | null {
  return legalMoves(p).some((l) => sameMove(l, m)) ? apply(p, m) : null;
}

/** "e2e4", "e7e8q" → a move, or null. */
export function parseMove(text: unknown): Move | null {
  const match = typeof text === "string" ? /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(text) : null;
  if (!match) return null;
  const move: Move = { from: squareIndex(match[1])!, to: squareIndex(match[2])! };
  if (match[3]) move.promotion = match[3] as Move["promotion"];
  return move;
}
export const moveText = (m: Move) => squareName(m.from) + squareName(m.to) + (m.promotion ?? "");

/** How a move is written down, such as Nf3, exd5, O-O or e8=Q#. */
export function san(p: Position, m: Move): string {
  const piece = p.board[m.from]!;
  const kind = piece.toUpperCase();
  const takes = !!p.board[m.to] || (kind === "P" && m.to === p.ep);
  let text: string;
  if (kind === "K" && Math.abs(m.to - m.from) === 2) text = m.to > m.from ? "O-O" : "O-O-O";
  else if (kind === "P") text = (takes ? `${squareName(m.from)[0]}x` : "") + squareName(m.to) + (m.promotion ? `=${m.promotion.toUpperCase()}` : "");
  else {
    const rivals = legalMoves(p).filter((l) => l.to === m.to && l.from !== m.from && p.board[l.from] === piece);
    let from = "";
    if (rivals.length) {
      const name = squareName(m.from);
      if (rivals.every((r) => (r.from & 7) !== (m.from & 7))) from = name[0];
      else if (rivals.every((r) => r.from >> 3 !== m.from >> 3)) from = name[1];
      else from = name;
    }
    text = kind + from + (takes ? "x" : "") + squareName(m.to);
  }
  const next = apply(p, m);
  return text + (inCheck(next) ? (legalMoves(next).length ? "+" : "#") : "");
}

/** Two positions are "the same" for the repetition rule when the board, the turn, castling and a REAL en passant match. */
export function positionKey(p: Position): string {
  const ep = p.ep !== null && legalMoves(p).some((m) => m.to === p.ep && p.board[m.from]?.toLowerCase() === "p") ? squareName(p.ep) : "-";
  return [...toFen(p).split(" ").slice(0, 3), ep].join(" ");
}

/** No series of moves could ever give checkmate: king against king, or with one bishop or knight, or bishops all on one colour. */
export function insufficientMaterial(board: (string | null)[]): boolean {
  const rest = board.flatMap((piece, i) => (piece && piece.toLowerCase() !== "k" ? [{ kind: piece.toLowerCase(), colour: ((i >> 3) + (i & 7)) % 2 }] : []));
  if (rest.length <= 1) return rest.every((x) => x.kind === "b" || x.kind === "n");
  return rest.every((x) => x.kind === "b" && x.colour === rest[0].colour);
}

/**
 * When someone's time runs out, the other side wins only if they could still give checkmate somehow; otherwise it's a
 * draw. A lone king never can. One knight or one-colour bishops can only with help from the other side's own pieces.
 */
export function canWinOnTime(board: (string | null)[], side: Side): boolean {
  const own: { kind: string; colour: number }[] = [];
  const theirs: { kind: string; colour: number }[] = [];
  board.forEach((piece, i) => {
    if (piece && piece.toLowerCase() !== "k") (sideOf(piece) === side ? own : theirs).push({ kind: piece.toLowerCase(), colour: ((i >> 3) + (i & 7)) % 2 });
  });
  if (own.length === 0) return false;
  if (own.length === 1 && own[0].kind === "n") return theirs.some((x) => x.kind !== "q");
  if (own.every((x) => x.kind === "b" && x.colour === own[0].colour)) {
    return theirs.some((x) => x.kind === "p" || x.kind === "n" || (x.kind === "b" && x.colour !== own[0].colour));
  }
  return true;
}

export type Ending = "checkmate" | "stalemate" | "material" | "repetition5" | "moves75";

/** Whether the game is over by itself. `seen` counts how often each position has happened, this one included. */
export function ending(p: Position, seen: Record<string, number>): Ending | null {
  if (legalMoves(p).length === 0) return inCheck(p) ? "checkmate" : "stalemate";
  if (insufficientMaterial(p.board)) return "material";
  if ((seen[positionKey(p)] ?? 0) >= 5) return "repetition5";
  if (p.halfmove >= 150) return "moves75";
  return null;
}

/** A draw the player whose turn it is may claim: the same position three times, or fifty moves each without progress. */
export function claimableDraw(p: Position, seen: Record<string, number>): "repetition" | "moves50" | null {
  if ((seen[positionKey(p)] ?? 0) >= 3) return "repetition";
  return p.halfmove >= 100 ? "moves50" : null;
}

/** Counts the positions reachable in `depth` moves. Published counts exist, so this proves the rules (see the tests). */
export function perft(p: Position, depth: number): number {
  const moves = legalMoves(p);
  if (depth <= 1) return depth === 1 ? moves.length : 1;
  return moves.reduce((sum, m) => sum + perft(apply(p, m), depth - 1), 0);
}
