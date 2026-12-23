import { useEffect, useMemo, useState, type ReactNode } from "react";
import { View, Text, StyleSheet, ActivityIndicator, ScrollView, Image, useWindowDimensions } from "react-native";
import { AppPressable } from "@/components/app-pressable";
import { TableGameRules } from "@/components/table-game-rules";
import { TableSeatLookPicker } from "@/components/table-seat-look-picker";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import { fanSpan, planHandFan, planOpponentFan, splitFanRows } from "@/lib/table-games/card-fan";
import { SUIT_MARK, SUITS, type PlayingCard, type Suit } from "@/lib/table-games/cards";
import { backgammonLegalMoves, type BackgammonState } from "@/lib/table-games/backgammon";
import { checkersLegalMoves, type CheckersState } from "@/lib/table-games/checkers";
import { chessLegalMoves, chessPieceGlyph, type ChessState } from "@/lib/table-games/chess";
import { euchreLegalCards, type EuchreState } from "@/lib/table-games/euchre";
import { heartsLegalCards, type HeartsState } from "@/lib/table-games/hearts";
import { TABLE_GAME_TITLES, type TableGameId } from "@/lib/table-games/ids";
import { pinochleLegalCards, type PinochleState } from "@/lib/table-games/pinochle";
import { cardOpeningLines, diceOpeningLines, squareTableSize } from "@/lib/table-games/opening";
import { TABLE_GAME_RULES } from "@/lib/table-games/rules";
import { seatsAroundTable } from "@/lib/table-games/seat-layout";
import {
  backgammonSideForSeat,
  checkersSideForSeat,
  chessColorForSeat,
  tableGameScoreLabel,
  type TableGameAction,
  type TableGameState,
} from "@/lib/table-games/session";
import { spadesLegalCards, type SpadesState } from "@/lib/table-games/spades";
import { SEAT_NAMES } from "@/lib/table-games/trick";
import { UR_TABLE_LOOK } from "@/lib/table-games/ur-look";

type Props = { gameId: TableGameId; fullPlay?: boolean };

type SeatLookView = {
  kind: "photo" | "free" | "shop" | "computer";
  photoUrl: string | null;
  avatarId: string | null;
  imageUrl: string | null;
  mark: string;
};

type SeatInfo = {
  seat: number;
  name: string;
  kind: "human" | "computer";
  look?: SeatLookView;
};

function suitInk(suit: Suit): string {
  return suit === "hearts" || suit === "diamonds" ? UR_TABLE_LOOK.suitRed : UR_TABLE_LOOK.indigo;
}

function CardBack({ count, compact, tiny }: { count?: number; compact?: boolean; tiny?: boolean }) {
  return (
    <View style={[styles.cardBack, compact ? styles.cardCompact : null, tiny ? styles.cardTiny : null]}>
      <Text pointerEvents="none" style={[styles.cardBackMark, tiny ? styles.cardTinyMark : null]}>
        UR
      </Text>
      {typeof count === "number" ? (
        <Text pointerEvents="none" style={styles.cardBackCount}>
          {count}
        </Text>
      ) : null}
    </View>
  );
}

function CardFace({
  card,
  picked,
  dim,
  compact,
}: {
  card: PlayingCard;
  picked?: boolean;
  dim?: boolean;
  compact?: boolean;
}) {
  const ink = suitInk(card.suit);
  return (
    <View
      style={[
        styles.cardFace,
        compact ? styles.cardCompact : null,
        {
          borderColor: picked ? UR_TABLE_LOOK.gold : UR_TABLE_LOOK.indigo,
          backgroundColor: picked ? UR_TABLE_LOOK.goldSoft : UR_TABLE_LOOK.cream,
          opacity: dim ? 0.45 : 1,
        },
      ]}
    >
      <Text pointerEvents="none" style={[styles.cardRank, compact ? styles.cardRankCompact : null, { color: ink }]}>
        {card.rank}
      </Text>
      <Text pointerEvents="none" style={[styles.cardSuit, compact ? styles.cardSuitCompact : null, { color: ink }]}>
        {SUIT_MARK[card.suit]}
      </Text>
    </View>
  );
}

function HandFan({
  cards,
  legalIds,
  selected,
  onPress,
  compact,
}: {
  cards: PlayingCard[];
  legalIds?: Set<string>;
  selected?: Set<string>;
  onPress?: (card: PlayingCard) => void;
  compact?: boolean;
}) {
  const { width } = useWindowDimensions();
  const cardWidth = compact ? 34 : 48;
  const cardHeight = compact ? 50 : 68;
  const available = Math.min(520, Math.max(220, width - 28));
  const plan = planHandFan({
    count: cards.length,
    cardWidth,
    available,
    minPeek: compact ? 16 : 20,
  });
  const rows = splitFanRows(cards, plan.perRow || cards.length || 1);

  return (
    <View style={styles.handFan}>
      {rows.map((row, rowIndex) => {
        const span = fanSpan(row.length, cardWidth, plan.peek);
        return (
          <View key={`fan-row-${rowIndex}`} style={{ width: span, height: cardHeight + 8 }}>
            {row.map((card, index) => {
              const legal = !legalIds || legalIds.has(card.id);
              const picked = selected?.has(card.id);
              return (
                <View
                  key={card.id}
                  style={[
                    styles.handFanCard,
                    {
                      left: index * plan.peek,
                      zIndex: picked ? 30 : index + 1,
                      top: picked ? 0 : 6,
                    },
                  ]}
                >
                  <AppPressable disabled={!onPress || !legal} onPress={() => onPress?.(card)}>
                    <CardFace card={card} picked={picked} dim={!legal} compact={compact} />
                  </AppPressable>
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

function ActionBtn({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const colors = useColors();
  return (
    <AppPressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.btn,
        {
          backgroundColor: colors.primary,
          borderColor: colors.gold,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Text pointerEvents="none" style={styles.btnText}>
        {label}
      </Text>
    </AppPressable>
  );
}

function ComputerAvatar() {
  return (
    <View style={styles.computerAvatar} accessibilityLabel="Computer player">
      <View style={styles.computerScreen} />
      <View style={styles.computerStand} />
      <View style={styles.computerBase} />
    </View>
  );
}

function SeatPortrait({
  look,
  name,
  computer,
}: {
  look?: SeatLookView;
  name: string;
  computer?: boolean;
}) {
  const imageUrl = look?.imageUrl;
  const isComputer = computer || look?.kind === "computer";
  return (
    <View style={styles.portrait}>
      {isComputer ? (
        <View style={styles.portraitBubble}>
          <ComputerAvatar />
        </View>
      ) : imageUrl ? (
        <Image source={{ uri: imageUrl }} style={styles.portraitImage} />
      ) : (
        <Text pointerEvents="none" style={styles.portraitMark}>
          {look?.mark ?? "UR"}
        </Text>
      )}
      <Text pointerEvents="none" style={styles.seatName}>
        {name}
      </Text>
    </View>
  );
}

function seatInfo(seats: SeatInfo[], seat: number): SeatInfo | undefined {
  return seats.find((row) => row.seat === seat);
}

function seatLabel(seats: SeatInfo[], seat: number, mySeat: number): string {
  const named = seatInfo(seats, seat);
  if (named?.name) return seat === mySeat ? "You" : named.name;
  return seat === mySeat ? "You" : SEAT_NAMES[seat] ?? "Player";
}

function OpponentCards({
  count,
  compact,
  axis,
}: {
  count: number;
  compact?: boolean;
  axis: "across" | "side";
}) {
  if (count <= 0) return null;
  const tiny = Boolean(compact);
  const cardWidth = tiny ? 26 : 34;
  const cardHeight = tiny ? 38 : 50;
  const available = axis === "side" ? (compact ? 168 : 210) : compact ? 168 : 220;
  const plan = planOpponentFan({
    count,
    cardSize: axis === "side" ? cardHeight : cardWidth,
    available,
    minPeek: axis === "side" ? 11 : 14,
  });
  const span = fanSpan(plan.shown, axis === "side" ? cardHeight : cardWidth, plan.peek);

  if (axis === "side") {
    return (
      <View style={[styles.sideCardFan, { height: span, width: cardWidth }]}>
        {Array.from({ length: plan.shown }).map((_, index) => (
          <View key={index} style={[styles.sideFanCard, { top: index * plan.peek, zIndex: index + 1 }]}>
            <CardBack compact tiny={tiny} count={index === 0 ? count : undefined} />
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={[styles.backFan, { width: span, height: cardHeight }]}>
      {Array.from({ length: plan.shown }).map((_, index) => (
        <View key={index} style={[styles.acrossFanCard, { left: index * plan.peek, zIndex: index + 1 }]}>
          <CardBack compact tiny={tiny} count={index === 0 ? count : undefined} />
        </View>
      ))}
    </View>
  );
}

function FourSeatTable({
  mySeat,
  seats,
  counts,
  sittingOut,
  center,
  nearCards,
  nearActions,
  dealerSeat,
  kitty,
}: {
  mySeat: number;
  seats: SeatInfo[];
  counts: number[];
  sittingOut?: number | null;
  center: ReactNode;
  nearCards: ReactNode;
  nearActions?: ReactNode;
  dealerSeat?: number;
  kitty?: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const tableSize = squareTableSize(width);
  const compact = tableSize < 400;
  const around = seatsAroundTable(mySeat, 4);
  const kittyFor = (seat: number) => (dealerSeat === seat && kitty ? <View style={styles.kittyByDealer}>{kitty}</View> : null);

  const portraitFor = (seat: number) => {
    const info = seatInfo(seats, seat);
    return (
      <SeatPortrait
        look={info?.look}
        name={seatLabel(seats, seat, mySeat)}
        computer={info?.kind === "computer"}
      />
    );
  };

  const opponentFront = (seat: number, axis: "across" | "side") => (
    <>
      {sittingOut === seat ? <Text style={styles.tableCopy}>Out</Text> : null}
      {sittingOut !== seat ? <OpponentCards count={counts[seat] ?? 0} compact={compact} axis={axis} /> : null}
    </>
  );

  return (
    <View style={styles.squareStage}>
      <View style={[styles.squareTable, { width: tableSize, height: tableSize }]}>
        <View style={styles.seatTop}>
          {portraitFor(around.across)}
          {opponentFront(around.across, "across")}
          {kittyFor(around.across)}
        </View>
        <View style={styles.midRow}>
          <View style={styles.seatLeft}>
            {portraitFor(around.left)}
            {opponentFront(around.left, "side")}
            {kittyFor(around.left)}
          </View>
          <View style={[styles.squareCenter, compact ? styles.squareCenterCompact : null]}>{center}</View>
          <View style={styles.seatRight}>
            {kittyFor(around.right)}
            {opponentFront(around.right, "side")}
            {portraitFor(around.right)}
          </View>
        </View>
        <View style={styles.seatBottom}>
          <View style={styles.nearCards}>{nearCards}</View>
          {kittyFor(around.near)}
          {portraitFor(around.near)}
        </View>
      </View>
      {nearActions ? <View style={styles.nearActions}>{nearActions}</View> : null}
    </View>
  );
}

function TwoSeatTable({
  mySeat,
  seats,
  board,
}: {
  mySeat: number;
  seats: SeatInfo[];
  board: ReactNode;
}) {
  const far = mySeat === 1 ? 0 : 1;
  const farInfo = seatInfo(seats, far);
  const nearInfo = seatInfo(seats, mySeat);
  return (
    <View style={styles.boardTable}>
      <SeatPortrait
        look={farInfo?.look}
        name={seatLabel(seats, far, mySeat)}
        computer={farInfo?.kind === "computer"}
      />
      <View style={styles.boardSlot}>{board}</View>
      <SeatPortrait look={nearInfo?.look} name="You" computer={nearInfo?.kind === "computer"} />
    </View>
  );
}

export function TableGamePanel({ gameId, fullPlay = false }: Props) {
  const colors = useColors();
  const utils = trpc.useUtils();
  const query = trpc.games.loadTableGame.useQuery(
    { gameId },
    { refetchInterval: 2500 },
  );
  const lookQuery = trpc.games.tableSeatLook.useQuery();
  const play = trpc.games.playTableGame.useMutation({
    onSuccess: (data) => {
      utils.games.loadTableGame.setData({ gameId }, data);
    },
  });
  const saveView = trpc.games.saveTableView.useMutation();
  const inviteFriend = trpc.games.inviteTableFriend.useMutation({
    onSuccess: () => void query.refetch(),
  });
  const acceptInvite = trpc.games.acceptTableInvite.useMutation({
    onSuccess: () => void query.refetch(),
  });
  const declineInvite = trpc.games.declineTableInvite.useMutation({
    onSuccess: () => void query.refetch(),
  });
  const [viewTab, setViewTab] = useState<"rules" | "play">(fullPlay ? "play" : "rules");
  const [passPick, setPassPick] = useState<string[]>([]);
  const [chessFrom, setChessFrom] = useState<number | null>(null);
  const [checkersPath, setCheckersPath] = useState<number[]>([]);
  const [bgFrom, setBgFrom] = useState<number | null>(null);
  const [showInvite, setShowInvite] = useState(!fullPlay);

  useEffect(() => {
    if (query.data?.viewTab) setViewTab(query.data.viewTab);
    else if (fullPlay) setViewTab("play");
  }, [query.data?.viewTab, gameId, fullPlay]);

  const state = query.data?.state as TableGameState | undefined;
  const mySeat = query.data?.mySeat ?? 0;
  const rules = query.data?.rules ?? TABLE_GAME_RULES[gameId];
  const friends = query.data?.friends ?? [];
  const invites = query.data?.invites ?? [];
  const seats = (query.data?.seats ?? []) as SeatInfo[];

  const act = (action: TableGameAction) => {
    play.mutate({ gameId, action });
    setPassPick([]);
    setChessFrom(null);
    setCheckersPath([]);
    setBgFrom(null);
  };

  const setView = (next: "rules" | "play") => {
    setViewTab(next);
    saveView.mutate({ gameId, viewTab: next });
  };

  const chessTargets = useMemo(() => {
    if (!state || state.gameId !== "chess" || chessFrom === null) return new Set<number>();
    return new Set(chessLegalMoves(state).filter((move) => move.from === chessFrom).map((move) => move.to));
  }, [state, chessFrom]);

  if (query.isLoading || !state) {
    return <ActivityIndicator color={colors.primary} />;
  }

  if (query.error) {
    return <Text style={{ color: colors.foreground, marginHorizontal: 16 }}>The table could not start. Open Play again.</Text>;
  }

  return (
    <View style={{ gap: 10, marginHorizontal: fullPlay ? 8 : 16, flex: fullPlay ? 1 : undefined }}>
      <View style={styles.tabRow}>
        <ActionBtn label="Rules" onPress={() => setView("rules")} />
        <ActionBtn label="Play" onPress={() => setView("play")} />
        <ActionBtn label="New game" onPress={() => act({ kind: "new" })} />
        {fullPlay ? (
          <ActionBtn label={showInvite ? "Hide invite" : "Invite a friend"} onPress={() => setShowInvite((open) => !open)} />
        ) : null}
      </View>
      {showInvite ? (
      <View style={[styles.board, { backgroundColor: colors.surface, borderColor: colors.gold }]}>
        <Text style={[styles.title, { color: colors.primary }]}>Invite a friend</Text>
        <Text style={{ color: colors.muted }}>
          Only accepted friends can sit here. Empty chairs stay computers until a friend accepts.
        </Text>
        {invites
          .filter((row) => row.incoming && row.status === "pending")
          .map((row) => (
            <View key={row.id} style={styles.tabRow}>
              <Text style={{ color: colors.foreground }}>A friend invited you to this table.</Text>
              <ActionBtn label="Accept" onPress={() => acceptInvite.mutate({ inviteId: row.id })} />
              <ActionBtn label="Decline" onPress={() => declineInvite.mutate({ inviteId: row.id })} />
            </View>
          ))}
        {friends.length ? (
          friends.map((friend) => (
            <ActionBtn
              key={friend.userId}
              label={`Invite ${friend.name}`}
              onPress={() => inviteFriend.mutate({ gameId, friendUserId: friend.userId })}
            />
          ))
        ) : (
          <Text style={{ color: colors.muted }}>Add a friend in Social first. Strangers cannot join this table.</Text>
        )}
        {seats.length ? (
          <Text style={{ color: colors.muted }}>
            Seats: {seats.map((seat) => `${seat.name}${seat.kind === "computer" ? " (computer)" : ""}`).join(" · ")}
          </Text>
        ) : null}
      </View>
      ) : null}
      {viewTab === "rules" ? <TableGameRules rules={rules} /> : null}
      {viewTab === "play" ? (
        <View style={[styles.board, { backgroundColor: UR_TABLE_LOOK.indigoDeep, borderColor: colors.gold }]}>
          <Text style={[styles.title, { color: colors.gold }]}>{TABLE_GAME_TITLES[gameId]}</Text>
          {lookQuery.isLoading ? (
            <ActivityIndicator color={colors.gold} />
          ) : lookQuery.data?.needsPick !== false ? (
            <TableSeatLookPicker firstGame />
          ) : (
            <>
          <Text style={{ color: UR_TABLE_LOOK.goldSoft }}>{tableGameScoreLabel(state)}</Text>
          <OpeningBanner state={state} seats={seats} mySeat={mySeat} />
          <Text style={{ color: UR_TABLE_LOOK.cream }}>{state.message}</Text>
          {play.isPending ? <ActivityIndicator color={colors.gold} /> : null}
          <TableSeatLookPicker />

          {state.gameId === "hearts" ? (
            <HeartsPlay state={state} mySeat={mySeat} seats={seats} passPick={passPick} setPassPick={setPassPick} act={act} />
          ) : null}
          {state.gameId === "spades" ? <SpadesPlay state={state} mySeat={mySeat} seats={seats} act={act} /> : null}
          {state.gameId === "euchre" ? <EuchrePlay state={state} mySeat={mySeat} seats={seats} act={act} /> : null}
          {state.gameId === "pinochle" ? <PinochlePlay state={state} mySeat={mySeat} seats={seats} act={act} /> : null}
          {state.gameId === "chess" ? (
            <TwoSeatTable
              mySeat={mySeat}
              seats={seats}
              board={
                <ChessPlay
                  state={state}
                  chessFrom={chessFrom}
                  targets={chessTargets}
                  onSquare={(index) => {
                    const myColor = chessColorForSeat(state, mySeat);
                    if (state.status !== "playing" || state.turn !== myColor) return;
                    if (chessFrom === null) {
                      if (state.board[index]?.color === myColor) setChessFrom(index);
                      return;
                    }
                    if (chessTargets.has(index)) {
                      const moves = chessLegalMoves(state).filter((move) => move.from === chessFrom && move.to === index);
                      act({ kind: "chess", from: chessFrom, to: index, promote: moves[0]?.promote });
                      return;
                    }
                    setChessFrom(state.board[index]?.color === myColor ? index : null);
                  }}
                />
              }
            />
          ) : null}
          {state.gameId === "checkers" ? (
            <TwoSeatTable
              mySeat={mySeat}
              seats={seats}
              board={
                <CheckersPlay
                  state={state}
                  path={checkersPath}
                  onSquare={(index) => {
                    const mySide = checkersSideForSeat(state, mySeat);
                    if (state.status !== "playing" || state.turn !== mySide) return;
                    const legal = checkersLegalMoves(state);
                    if (!checkersPath.length) {
                      if (legal.some((move) => move.path[0] === index)) setCheckersPath([index]);
                      return;
                    }
                    const next = [...checkersPath, index];
                    const match = legal.find((move) => move.path.join(",") === next.join(","));
                    if (match) {
                      act({ kind: "checkers", path: match.path });
                      return;
                    }
                    if (legal.some((move) => next.every((step, i) => move.path[i] === step))) {
                      setCheckersPath(next);
                      return;
                    }
                    setCheckersPath(legal.some((move) => move.path[0] === index) ? [index] : []);
                  }}
                />
              }
            />
          ) : null}
          {state.gameId === "backgammon" ? (
            <TwoSeatTable
              mySeat={mySeat}
              seats={seats}
              board={<BackgammonPlay state={state} mySeat={mySeat} from={bgFrom} setFrom={setBgFrom} act={act} />}
            />
          ) : null}
            </>
          )}
        </View>
      ) : (
        <Text style={{ color: colors.muted }}>Open Play when you are ready. The rules stay on this tab after reload.</Text>
      )}
    </View>
  );
}

function HeartsPlay({
  state,
  mySeat,
  seats,
  passPick,
  setPassPick,
  act,
}: {
  state: HeartsState;
  mySeat: number;
  seats: SeatInfo[];
  passPick: string[];
  setPassPick: (ids: string[]) => void;
  act: (action: TableGameAction) => void;
}) {
  const seat = mySeat as 0 | 1 | 2 | 3;
  const legal = new Set(heartsLegalCards(state, seat).map((card) => card.id));
  const alreadyPassed = Boolean(state.passReady?.[seat]);
  const { width } = useWindowDimensions();
  const compact = width < 420;
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.tableCopy}>Trick {Math.min(13, state.trickNumber + 1)} of 13</Text>
      <FourSeatTable
        mySeat={mySeat}
        seats={seats}
        counts={state.hands.map((hand) => hand.length)}
        center={<TrickLine trick={state.trick} mySeat={mySeat} />}
        nearCards={
          state.phase === "passing" && !alreadyPassed ? (
            <HandFan
              compact={compact}
              cards={state.hands[seat] ?? []}
              selected={new Set(passPick)}
              onPress={(card) => {
                setPassPick(
                  passPick.includes(card.id) ? passPick.filter((id) => id !== card.id) : [...passPick, card.id].slice(0, 3),
                );
              }}
            />
          ) : (
            <HandFan
              compact={compact}
              cards={state.hands[seat] ?? []}
              legalIds={state.phase === "playing" && state.turn === seat ? legal : new Set()}
              onPress={(card) => act({ kind: "play", cardId: card.id })}
            />
          )
        }
        nearActions={
          state.phase === "passing" ? (
            alreadyPassed ? (
              <Text style={styles.tableCopy}>Waiting for the other players to pass.</Text>
            ) : (
              <>
                <Text style={styles.tableCopy}>Tap 3 cards to pass.</Text>
                <ActionBtn label="Pass 3 cards" disabled={passPick.length !== 3} onPress={() => act({ kind: "pass", cardIds: passPick })} />
              </>
            )
          ) : null
        }
      />
      {state.phase === "handOver" ? <ActionBtn label="Next hand" onPress={() => act({ kind: "nextHand" })} /> : null}
    </View>
  );
}

function SpadesPlay({
  state,
  mySeat,
  seats,
  act,
}: {
  state: SpadesState;
  mySeat: number;
  seats: SeatInfo[];
  act: (action: TableGameAction) => void;
}) {
  const seat = mySeat as 0 | 1 | 2 | 3;
  const legal = new Set(spadesLegalCards(state, seat).map((card) => card.id));
  const { width } = useWindowDimensions();
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.tableCopy}>
        Bids: {state.bids.map((bid, index) => `${seatLabel(seats, index, mySeat)} ${bid ?? "-"}`).join(" · ")}
      </Text>
      <FourSeatTable
        mySeat={mySeat}
        seats={seats}
        counts={state.hands.map((hand) => hand.length)}
        center={<TrickLine trick={state.trick} mySeat={mySeat} />}
        nearCards={
          <HandFan
            compact={width < 420}
            cards={state.hands[seat] ?? []}
            legalIds={state.phase === "playing" && state.turn === seat ? legal : new Set()}
            onPress={(card) => act({ kind: "play", cardId: card.id })}
          />
        }
        nearActions={
          state.phase === "bidding" && state.turn === seat ? (
            <ScrollView horizontal contentContainerStyle={{ gap: 6 }}>
              {Array.from({ length: 14 }, (_, bid) => (
                <ActionBtn key={bid} label={bid === 0 ? "Nil" : String(bid)} onPress={() => act({ kind: "bid", bid })} />
              ))}
            </ScrollView>
          ) : null
        }
      />
      {state.phase === "handOver" ? <ActionBtn label="Next hand" onPress={() => act({ kind: "nextHand" })} /> : null}
    </View>
  );
}

function EuchrePlay({
  state,
  mySeat,
  seats,
  act,
}: {
  state: EuchreState;
  mySeat: number;
  seats: SeatInfo[];
  act: (action: TableGameAction) => void;
}) {
  const seat = mySeat as 0 | 1 | 2 | 3;
  const legal = new Set(euchreLegalCards(state, seat).map((card) => card.id));
  const { width } = useWindowDimensions();
  const canLeadOrFollow = state.phase === "playing" && state.turn === seat;
  const canDiscard = state.phase === "dealerDiscard" && state.dealer === seat;
  return (
    <View style={{ gap: 8 }}>
      <FourSeatTable
        mySeat={mySeat}
        seats={seats}
        counts={state.hands.map((hand) => hand.length)}
        sittingOut={state.sittingOut}
        dealerSeat={state.dealer}
        kitty={<EuchreKitty state={state} />}
        center={
          <View style={{ alignItems: "center", gap: 6 }}>
            {state.trump ? <Text style={styles.tableCopy}>Trump {state.trump}</Text> : null}
            <TrickLine trick={state.trick} mySeat={mySeat} />
          </View>
        }
        nearCards={
          <HandFan
            compact={width < 420}
            cards={state.hands[seat] ?? []}
            legalIds={canDiscard || canLeadOrFollow ? (canDiscard ? undefined : legal) : new Set()}
            onPress={(card) => {
              if (canDiscard) act({ kind: "discard", cardId: card.id });
              else if (legal.has(card.id)) act({ kind: "play", cardId: card.id });
            }}
          />
        }
        nearActions={
          <>
            {state.phase === "bid1" && state.turn === seat ? (
              <View style={styles.tabRow}>
                <ActionBtn label="Order up" onPress={() => act({ kind: "order" })} />
                <ActionBtn label="Alone" onPress={() => act({ kind: "order", alone: true })} />
                <ActionBtn label="Pass" onPress={() => act({ kind: "pass" })} />
              </View>
            ) : null}
            {state.phase === "bid2" && state.turn === seat ? (
              <View style={{ gap: 6 }}>
                <View style={styles.tabRow}>
                  {SUITS.filter((suit) => suit !== state.upcard.suit).map((suit) => (
                    <ActionBtn key={suit} label={suit} onPress={() => act({ kind: "call", suit })} />
                  ))}
                </View>
                {state.dealer !== seat ? <ActionBtn label="Pass" onPress={() => act({ kind: "pass" })} /> : null}
              </View>
            ) : null}
            {canDiscard ? <Text style={styles.tableCopy}>Tap one card to discard after you pick up the upcard.</Text> : null}
            {canLeadOrFollow ? <Text style={styles.tableCopy}>Your turn. Play a card.</Text> : null}
          </>
        }
      />
      {state.phase === "handOver" ? <ActionBtn label="Next hand" onPress={() => act({ kind: "nextHand" })} /> : null}
    </View>
  );
}

function PinochlePlay({
  state,
  mySeat,
  seats,
  act,
}: {
  state: PinochleState;
  mySeat: number;
  seats: SeatInfo[];
  act: (action: TableGameAction) => void;
}) {
  const seat = mySeat as 0 | 1 | 2 | 3;
  const legal = new Set(pinochleLegalCards(state, seat).map((card) => card.id));
  const { width } = useWindowDimensions();
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.tableCopy}>
        High bid {state.highBid || "none"}
        {state.trump ? ` · Trump ${state.trump}` : ""}
      </Text>
      <FourSeatTable
        mySeat={mySeat}
        seats={seats}
        counts={state.hands.map((hand) => hand.length)}
        center={<TrickLine trick={state.trick} mySeat={mySeat} />}
        nearCards={
          <HandFan
            compact={width < 420}
            cards={state.hands[seat] ?? []}
            legalIds={state.turn === seat && state.phase === "playing" ? legal : new Set()}
            onPress={(card) => act({ kind: "play", cardId: card.id })}
          />
        }
        nearActions={
          <>
            {state.phase === "bidding" && state.turn === seat ? (
              <View style={styles.tabRow}>
                <ActionBtn
                  label={`Bid ${Math.max(250, state.highBid + 10)}`}
                  onPress={() => act({ kind: "bid", bid: Math.max(250, state.highBid + 10) })}
                />
                <ActionBtn label="Pass" onPress={() => act({ kind: "pass" })} />
              </View>
            ) : null}
            {state.phase === "trump" && state.turn === seat ? (
              <View style={styles.tabRow}>
                {SUITS.map((suit: Suit) => (
                  <ActionBtn key={suit} label={suit} onPress={() => act({ kind: "trump", suit })} />
                ))}
              </View>
            ) : null}
          </>
        }
      />
      {state.phase === "handOver" ? <ActionBtn label="Next hand" onPress={() => act({ kind: "nextHand" })} /> : null}
    </View>
  );
}

function OpeningBanner({
  state,
  seats,
  mySeat,
}: {
  state: TableGameState;
  seats: SeatInfo[];
  mySeat: number;
}) {
  const names = [0, 1, 2, 3].map((seat) => seatLabel(seats, seat, mySeat));
  const twoNames = [seatLabel(seats, mySeat, mySeat), seatLabel(seats, mySeat === 0 ? 1 : 0, mySeat)];
  if (state.gameId === "chess" || state.gameId === "checkers" || state.gameId === "backgammon") {
    if (!state.opening) return null;
    return (
      <View style={{ gap: 2 }}>
        {diceOpeningLines(state.opening, twoNames).map((line) => (
          <Text key={line} style={{ color: UR_TABLE_LOOK.goldSoft }}>
            {line}
          </Text>
        ))}
      </View>
    );
  }
  if (!state.opening) return null;
  const turnName = seatLabel(seats, state.turn, mySeat);
  const dealerName = seatLabel(seats, "dealer" in state ? state.dealer : state.opening.dealer, mySeat);
  return (
    <View style={{ gap: 2 }}>
      {cardOpeningLines(state.opening, names).map((line) => (
        <Text key={line} style={{ color: UR_TABLE_LOOK.goldSoft }}>
          {line}
        </Text>
      ))}
      <Text style={{ color: UR_TABLE_LOOK.cream }}>
        Dealer: {dealerName}. Turn: {turnName}.
      </Text>
    </View>
  );
}

function EuchreKitty({ state }: { state: EuchreState }) {
  const faceDown = Math.max(0, (state.kitty?.length ?? 4) - (state.phase === "bid1" ? 1 : 0));
  const showUpcard = state.phase === "bid1";
  return (
    <View style={styles.kittyPile} accessibilityLabel="Kitty by the dealer">
      <Text style={styles.tableCopy}>Kitty</Text>
      <View style={styles.kittyStack}>
        {Array.from({ length: Math.min(3, faceDown) }).map((_, index) => (
          <View key={`kitty-down-${index}`} style={[styles.kittyBack, { top: 10 - index * 3, left: 8 - index * 2 }]}>
            <CardBack compact tiny />
          </View>
        ))}
        {showUpcard ? (
          <View style={styles.kittyUp}>
            <CardFace card={state.upcard} compact />
          </View>
        ) : null}
      </View>
      <Text style={styles.tableCopy}>
        {showUpcard ? "1 up, 3 down" : `${Math.max(0, faceDown)} face down`}
      </Text>
    </View>
  );
}

function TrickLine({ trick, mySeat }: { trick: Array<{ seat: 0 | 1 | 2 | 3; card: PlayingCard }>; mySeat: number }) {
  if (!trick.length) return <Text style={styles.tableCopy}>No card in the middle yet.</Text>;
  const around = seatsAroundTable(mySeat, 4);
  const cardFor = (seat: number) => trick.find((play) => play.seat === seat)?.card;
  const slot = (seat: number, label: string) => {
    const card = cardFor(seat);
    return (
      <View style={styles.trickSeat}>
        {card ? (
          <>
            <Text style={styles.seatName}>{label}</Text>
            <CardFace card={card} compact />
          </>
        ) : (
          <View style={styles.trickEmpty} />
        )}
      </View>
    );
  };
  return (
    <View style={styles.trickCross}>
      {slot(around.across, "Across")}
      <View style={styles.trickMid}>
        {slot(around.left, "Left")}
        {slot(around.right, "Right")}
      </View>
      {slot(around.near, "You")}
    </View>
  );
}

function ChessPlay({
  state,
  chessFrom,
  targets,
  onSquare,
}: {
  state: ChessState;
  chessFrom: number | null;
  targets: Set<number>;
  onSquare: (index: number) => void;
}) {
  const { width } = useWindowDimensions();
  const size = Math.min(336, Math.max(224, width - 64));
  const square = Math.floor(size / 8);
  return (
    <View style={styles.boardFrame}>
      <View style={[styles.grid, { width: square * 8 }]}>
        {state.board.map((piece, index) => {
          const row = Math.floor(index / 8);
          const col = index % 8;
          const dark = (row + col) % 2 === 1;
          return (
            <AppPressable
              key={index}
              onPress={() => onSquare(index)}
              style={[
                styles.square,
                {
                  width: square,
                  height: square,
                  backgroundColor:
                    chessFrom === index
                      ? UR_TABLE_LOOK.violet
                      : targets.has(index)
                        ? UR_TABLE_LOOK.gold
                        : dark
                          ? UR_TABLE_LOOK.indigo
                          : UR_TABLE_LOOK.goldSoft,
                },
              ]}
            >
              <Text
                pointerEvents="none"
                style={{ fontSize: 22, color: piece?.color === "w" ? UR_TABLE_LOOK.gold : UR_TABLE_LOOK.ink }}
              >
                {piece ? chessPieceGlyph(piece) : ""}
              </Text>
            </AppPressable>
          );
        })}
      </View>
    </View>
  );
}

function CheckersPlay({
  state,
  path,
  onSquare,
}: {
  state: CheckersState;
  path: number[];
  onSquare: (index: number) => void;
}) {
  const legal = checkersLegalMoves(state);
  const starts = new Set(legal.map((move) => move.path[0]));
  const { width } = useWindowDimensions();
  const size = Math.min(336, Math.max(224, width - 64));
  const square = Math.floor(size / 8);
  return (
    <View style={styles.boardFrame}>
      <View style={[styles.grid, { width: square * 8 }]}>
        {state.board.map((piece, index) => {
          const row = Math.floor(index / 8);
          const col = index % 8;
          const dark = (row + col) % 2 === 1;
          return (
            <AppPressable
              key={index}
              onPress={() => onSquare(index)}
              style={[
                styles.square,
                {
                  width: square,
                  height: square,
                  backgroundColor: path.includes(index)
                    ? UR_TABLE_LOOK.gold
                    : starts.has(index)
                      ? UR_TABLE_LOOK.violet
                      : dark
                        ? UR_TABLE_LOOK.indigo
                        : UR_TABLE_LOOK.goldSoft,
                },
              ]}
            >
              {piece ? (
                <View
                  style={[
                    styles.checker,
                    {
                      backgroundColor: piece.side === "r" ? UR_TABLE_LOOK.gold : UR_TABLE_LOOK.indigoDeep,
                      borderColor: piece.side === "r" ? UR_TABLE_LOOK.indigo : UR_TABLE_LOOK.gold,
                    },
                  ]}
                >
                  {piece.king ? (
                    <Text pointerEvents="none" style={{ color: piece.side === "r" ? UR_TABLE_LOOK.indigo : UR_TABLE_LOOK.gold, fontWeight: "800" }}>
                      K
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </AppPressable>
          );
        })}
      </View>
    </View>
  );
}

function BackgammonPlay({
  state,
  mySeat,
  from,
  setFrom,
  act,
}: {
  state: BackgammonState;
  mySeat: number;
  from: number | null;
  setFrom: (value: number | null) => void;
  act: (action: TableGameAction) => void;
}) {
  const legal = backgammonLegalMoves(state);
  const mySide = backgammonSideForSeat(state, mySeat);
  const { width } = useWindowDimensions();
  const pointWidth = width < 400 ? 36 : 48;
  return (
    <View style={{ gap: 8, width: "100%" }}>
      <Text style={styles.tableCopy}>
        Dice {state.dice.join(", ") || "—"} · Bar you {state.bar.w} / other {state.bar.b} · Off you {state.off.w} / other{" "}
        {state.off.b}
      </Text>
      {!state.rolled && state.turn === mySide && state.status === "playing" ? (
        <ActionBtn label="Roll dice" onPress={() => act({ kind: "roll" })} />
      ) : null}
      <View style={styles.backgammonBoard}>
        {state.points.map((value, index) => {
          const goldPoint = index % 2 === 0;
          return (
            <AppPressable
              key={index}
              onPress={() => setFrom(index)}
              style={[
                styles.point,
                {
                  width: pointWidth,
                  borderColor: from === index ? UR_TABLE_LOOK.gold : UR_TABLE_LOOK.indigo,
                  backgroundColor: goldPoint ? UR_TABLE_LOOK.goldSoft : UR_TABLE_LOOK.indigo,
                },
              ]}
            >
              <Text pointerEvents="none" style={{ color: goldPoint ? UR_TABLE_LOOK.indigo : UR_TABLE_LOOK.goldSoft, fontSize: 10 }}>
                {index + 1}
              </Text>
              <View style={styles.checkerStack}>
                {Array.from({ length: Math.min(5, Math.abs(value)) }).map((_, i) => (
                  <View
                    key={i}
                    style={[
                      styles.pip,
                      {
                        backgroundColor: value > 0 ? UR_TABLE_LOOK.gold : UR_TABLE_LOOK.indigoDeep,
                        borderColor: value > 0 ? UR_TABLE_LOOK.indigo : UR_TABLE_LOOK.gold,
                      },
                    ]}
                  />
                ))}
                {Math.abs(value) > 5 ? (
                  <Text pointerEvents="none" style={{ color: goldPoint ? UR_TABLE_LOOK.ink : UR_TABLE_LOOK.cream, fontSize: 10 }}>
                    {Math.abs(value)}
                  </Text>
                ) : null}
              </View>
            </AppPressable>
          );
        })}
      </View>
      {(mySide === "w" ? state.bar.w : state.bar.b) > 0 ? (
        <ActionBtn label="Select the bar" onPress={() => setFrom(24)} />
      ) : null}
      <View style={styles.tabRow}>
        {legal
          .filter((move) => from === null || move.from === from)
          .map((move) => (
            <ActionBtn
              key={`${move.from}-${move.die}`}
              label={`${move.from === 24 ? "Bar" : move.from + 1} with ${move.die}`}
              onPress={() => act({ kind: "backgammon", from: move.from, die: move.die })}
            />
          ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btn: { borderRadius: 12, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800" },
  board: { borderRadius: 16, borderWidth: 2, padding: 14, gap: 8 },
  title: { fontSize: 18, fontWeight: "800" },
  tableCopy: { color: UR_TABLE_LOOK.cream, fontSize: 13, lineHeight: 19 },
  cardFace: {
    width: 48,
    height: 68,
    borderRadius: 8,
    borderWidth: 2,
    padding: 4,
    justifyContent: "space-between",
  },
  cardCompact: { width: 34, height: 50, padding: 3 },
  cardTiny: { width: 26, height: 38, padding: 2 },
  cardRank: { fontWeight: "800", fontSize: 14 },
  cardRankCompact: { fontSize: 12 },
  cardSuit: { fontWeight: "800", fontSize: 18, alignSelf: "flex-end" },
  cardSuitCompact: { fontSize: 14 },
  cardBack: {
    width: 48,
    height: 68,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: UR_TABLE_LOOK.gold,
    backgroundColor: UR_TABLE_LOOK.indigo,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  cardTinyMark: { fontSize: 11 },
  cardBackMark: { color: UR_TABLE_LOOK.gold, fontWeight: "800", fontSize: 16 },
  cardBackCount: { color: UR_TABLE_LOOK.goldSoft, fontSize: 11, fontWeight: "700" },
  squareStage: { alignItems: "center", gap: 8, width: "100%" },
  squareTable: {
    alignSelf: "center",
    borderRadius: 28,
    borderWidth: 4,
    borderColor: UR_TABLE_LOOK.gold,
    backgroundColor: UR_TABLE_LOOK.indigo,
    paddingVertical: 10,
    paddingHorizontal: 8,
    gap: 6,
    overflow: "hidden",
  },
  seatTop: {
    alignItems: "center",
    gap: 6,
    zIndex: 2,
  },
  midRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    zIndex: 2,
  },
  seatBottom: {
    alignItems: "center",
    gap: 6,
    zIndex: 2,
  },
  seatLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    zIndex: 2,
  },
  seatRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    zIndex: 2,
  },
  squareCenter: {
    flex: 1,
    minHeight: 88,
    maxHeight: 168,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: UR_TABLE_LOOK.goldSoft,
    backgroundColor: UR_TABLE_LOOK.indigoDeep,
    padding: 6,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  squareCenterCompact: {
    minHeight: 80,
    maxHeight: 148,
    padding: 4,
  },
  kittyByDealer: { alignItems: "center", justifyContent: "center" },
  kittyPile: { alignItems: "center", gap: 2 },
  kittyStack: { width: 46, height: 62, alignItems: "center", justifyContent: "center" },
  kittyBack: { position: "absolute", top: 8, left: 6 },
  kittyUp: { position: "absolute", top: 0, left: 0 },
  nearCards: { alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 4, width: "100%" },
  nearActions: { alignItems: "center", gap: 6, width: "100%" },
  boardTable: {
    borderRadius: 28,
    borderWidth: 4,
    borderColor: UR_TABLE_LOOK.gold,
    backgroundColor: UR_TABLE_LOOK.indigo,
    padding: 12,
    gap: 12,
    alignItems: "center",
  },
  tableCenter: {
    width: "100%",
    minHeight: 88,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: UR_TABLE_LOOK.goldSoft,
    backgroundColor: UR_TABLE_LOOK.indigoDeep,
    padding: 8,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  boardSlot: {
    width: "100%",
    minHeight: 88,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: UR_TABLE_LOOK.goldSoft,
    backgroundColor: UR_TABLE_LOOK.indigoDeep,
    padding: 8,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
    overflow: "visible",
  },
  handFan: { alignItems: "center", gap: 8 },
  handFanCard: { position: "absolute" },
  backFan: { position: "relative" },
  acrossFanCard: { position: "absolute", top: 0 },
  sideCardFan: { position: "relative" },
  sideFanCard: { position: "absolute", left: 0 },
  portrait: { alignItems: "center", gap: 2 },
  portraitBubble: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: UR_TABLE_LOOK.gold,
    backgroundColor: UR_TABLE_LOOK.indigoDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  portraitImage: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: UR_TABLE_LOOK.gold },
  portraitMark: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: "hidden",
    textAlign: "center",
    lineHeight: 40,
    backgroundColor: UR_TABLE_LOOK.gold,
    color: UR_TABLE_LOOK.indigoDeep,
    fontWeight: "800",
  },
  computerAvatar: { alignItems: "center", justifyContent: "center" },
  computerScreen: {
    width: 18,
    height: 12,
    borderRadius: 2,
    borderWidth: 2,
    borderColor: UR_TABLE_LOOK.gold,
    backgroundColor: UR_TABLE_LOOK.goldSoft,
  },
  computerStand: { width: 4, height: 3, backgroundColor: UR_TABLE_LOOK.gold },
  computerBase: { width: 12, height: 2, borderRadius: 1, backgroundColor: UR_TABLE_LOOK.gold },
  seatName: { color: UR_TABLE_LOOK.gold, fontSize: 11, fontWeight: "800", maxWidth: 72, textAlign: "center" },
  trickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  trickCross: { alignItems: "center", gap: 4 },
  trickMid: { flexDirection: "row", alignItems: "center", gap: 10 },
  trickSeat: { alignItems: "center", gap: 2, minWidth: 36 },
  trickEmpty: { width: 34, height: 50 },
  boardFrame: {
    alignSelf: "center",
    borderWidth: 3,
    borderColor: UR_TABLE_LOOK.gold,
    borderRadius: 8,
    overflow: "hidden",
  },
  grid: { width: 320, flexDirection: "row", flexWrap: "wrap" },
  square: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  checker: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  backgammonBoard: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    padding: 8,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: UR_TABLE_LOOK.gold,
    backgroundColor: UR_TABLE_LOOK.indigoDeep,
  },
  point: { width: 48, minHeight: 68, borderWidth: 1, borderRadius: 8, padding: 4, alignItems: "center" },
  checkerStack: { alignItems: "center", gap: 2, marginTop: 4 },
  pip: { width: 16, height: 16, borderRadius: 8, borderWidth: 1 },
});
