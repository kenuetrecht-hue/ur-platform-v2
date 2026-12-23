import { beforeEach, describe, expect, it } from "vitest";
import { applyChessMove, chessLegalMoves, createChessGame } from "../lib/table-games/chess";
import {
  _clearTableGamesForTests,
  loadOrStartTableGame,
  peekTableGame,
  playTableGameAction,
  restoreTableGames,
  restoreTableGamesUi,
  saveTableGamesUi,
  saveTableGameView,
} from "../server/_core/table-games-service";

describe("table game save and reload", () => {
  beforeEach(() => {
    _clearTableGamesForTests();
  });

  it("saves board, turn, score, and rules tab, then reloads the same game", () => {
    const started = loadOrStartTableGame("member-9", "chess");
    expect(started.viewTab).toBe("rules");
    saveTableGameView("member-9", "chess", "play");
    if (started.state.gameId !== "chess") throw new Error("expected chess");
    const openingMove =
      chessLegalMoves(started.state).find((move) => move.from === 52 && move.to === 36) ??
      chessLegalMoves(started.state).find((move) => move.from === 12 && move.to === 28) ??
      chessLegalMoves(started.state)[0];
    expect(openingMove).toBeTruthy();
    const from = openingMove!.from;
    const to = openingMove!.to;
    const movedPiece = started.state.board[from];
    const moved = playTableGameAction("member-9", "chess", { kind: "chess", from, to });
    expect(moved.state.gameId).toBe("chess");
    if (moved.state.gameId !== "chess") throw new Error("expected chess");
    expect(moved.state.board[from]).toBeNull();
    expect(movedPiece?.type).toBeTruthy();
    expect(moved.state.opening?.kind).toBe("dice");
    expect(moved.viewTab).toBe("play");

    const snapshot = JSON.stringify(moved.state);
    _clearTableGamesForTests();
    restoreTableGames([
      {
        userId: "member-9",
        gameId: "chess",
        stateJson: snapshot,
        viewTab: "play",
        updatedAt: moved.updatedAt,
      },
    ]);
    restoreTableGamesUi([{ userId: "member-9", selectedTab: "chess" }]);
    const reloaded = peekTableGame("member-9", "chess");
    expect(reloaded?.viewTab).toBe("play");
    expect(reloaded?.state.gameId).toBe("chess");
    if (reloaded?.state.gameId !== "chess") throw new Error("expected chess");
    expect(reloaded.state.board[from]).toBeNull();
    expect(reloaded.state.turn).toBe(moved.state.turn);
    expect(reloaded.state.opening?.rounds).toEqual(moved.state.opening?.rounds);
    expect(reloaded.state.opening?.firstSeat).toBe(moved.state.opening?.firstSeat);
    expect(reloaded.state.score.you).toBe(moved.state.score.you);
  });

  it("keeps each signed-in user on their own saved table", () => {
    playTableGameAction("member-a", "hearts", { kind: "new" });
    saveTableGamesUi("member-a", "hearts");
    saveTableGamesUi("member-b", "spades");
    expect(peekTableGame("member-b", "hearts")).toBeNull();
    const other = loadOrStartTableGame("member-b", "hearts");
    expect(other.state.gameId).toBe("hearts");
    expect(peekTableGame("member-a", "hearts")?.state).not.toBe(other.state);
  });

  it("does not treat a broken save as a finished chess game", () => {
    restoreTableGames([
      {
        userId: "member-9",
        gameId: "chess",
        stateJson: "{not-json",
        viewTab: "play",
        updatedAt: "now",
      },
    ]);
    const fresh = loadOrStartTableGame("member-9", "chess");
    expect(fresh.state.gameId).toBe("chess");
    if (fresh.state.gameId !== "chess") throw new Error("expected chess");
    expect(fresh.state.board[60]?.type).toBe("k");
    const opened = applyChessMove(createChessGame(), { from: 52, to: 36 });
    expect(opened.turn).toBe("b");
  });
});
