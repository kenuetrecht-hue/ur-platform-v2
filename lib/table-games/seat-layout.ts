/** Seat the signed-in player on the near side. Partner sits across. Next player sits on the right. */

export function relativeSeat(mySeat: number, seat: number, seatCount = 4): "near" | "left" | "across" | "right" {
  const offset = ((seat - mySeat) % seatCount + seatCount) % seatCount;
  if (seatCount === 2) return offset === 0 ? "near" : "across";
  if (offset === 0) return "near";
  if (offset === 1) return "right";
  if (offset === 2) return "across";
  return "left";
}

export function seatsAroundTable(mySeat: number, seatCount = 4): { near: number; left: number; across: number; right: number } {
  return {
    near: mySeat,
    right: (mySeat + 1) % seatCount,
    across: (mySeat + 2) % seatCount,
    left: (mySeat + (seatCount - 1)) % seatCount,
  };
}
