import type { Metadata } from "next";
import { GamesTop } from "@/components/games/GamesTop";
import { Card } from "@/components/ui/Card";
import { LUDO_MISSES, LUDO_TURN_SECONDS } from "@/lib/games/referee";

export const metadata: Metadata = { title: "Rules of Chess and Ludo — Modern Talent Hub" };

const List = ({ items }: { items: string[] }) => <ul className="ml-5 list-disc space-y-1.5 text-sm leading-relaxed text-ink-soft">{items.map((x) => <li key={x}>{x}</li>)}</ul>;

export default function RulesPage() {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <GamesTop title="How to play" text="The app knows the rules and won't let anyone make a wrong move." />
      <Card className="flex scroll-mt-20 flex-col gap-3">
        <h2 id="chess" className="scroll-mt-20 font-head text-lg font-extrabold">♟️ Chess</h2>
        <List items={[
          "White moves first. Tap a piece to see where it can go, then tap the square.",
          "Check: your king is attacked, and you must do something about it. Checkmate: nothing helps, and the game is lost.",
          "Castling: the king moves two squares towards a rook and the rook jumps over it. Neither may have moved before, the squares between must be empty, and the king may not be in check, pass through it or land in it. Tap the king, then the square two steps away.",
          "En passant: when a pawn goes two squares and lands beside an enemy pawn, that pawn may take it as if it had gone one square, but only on the very next move.",
          "Promotion: a pawn that reaches the last row becomes a queen, rook, bishop or knight. You choose.",
          "Draws: stalemate (no legal move, but not in check); not enough pieces for checkmate; both players agree; the same position three times or 50 moves each without a capture or a pawn move, if the player to move claims it. At five times, or 75 moves, it is a draw by itself.",
          "The clock: each player has their own time. If yours runs out you lose, unless the other player has too few pieces to give checkmate: then it is a draw.",
          "If you lose your connection, your clock goes on. Open the room again and carry on.",
        ]} />
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 id="ludo" className="scroll-mt-20 font-head text-lg font-extrabold">🎲 Ludo</h2>
        <p className="text-sm text-ink-soft">Families play Ludo in slightly different ways. These are the rules here.</p>
        <List items={[
          "Bring all four of your tokens round the board and home before the others.",
          "You need a 6 to bring a token out of the yard. A 6 also gives you another roll.",
          "Three 6s in a row: the third one isn't played and your turn ends.",
          "Land on another player's single token to send it back to its yard. You get another roll.",
          "The eight squares with a star are safe: nobody can be sent back from them.",
          "Two tokens of the same colour on one square are a block: others may pass it, but not land on it.",
          "You need the exact number to reach home. Bringing a token home gives you another roll.",
          `You have ${LUDO_TURN_SECONDS} seconds for each step. If you miss it, your turn passes, and a number you have rolled is played for you. Miss ${LUDO_MISSES} turns in a row and you are out of the game.`,
          "The others play on for second and third place.",
        ]} />
      </Card>
    </div>
  );
}
