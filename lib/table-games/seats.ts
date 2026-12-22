export type TableSeatControl = {
  actingSeat: number;
  humanSeats: number[];
};

export const SOLO_SEATS: TableSeatControl = {
  actingSeat: 0,
  humanSeats: [0],
};

export function isHumanSeat(seat: number, humanSeats: number[]): boolean {
  return humanSeats.includes(seat);
}

export function cardSeatCount(gameId: string): number {
  return gameId === "chess" || gameId === "checkers" || gameId === "backgammon" ? 2 : 4;
}
