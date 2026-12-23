import { useEffect, useMemo, useState, type ReactNode } from "react";
import { View, Text, StyleSheet, ActivityIndicator, ScrollView, Image, useWindowDimensions } from "react-native";
import { AppPressable } from "@/components/app-pressable";
import { TableGameRules } from "@/components/table-game-rules";
import { TableSeatLookPicker } from "@/components/table-seat-look-picker";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import { SUIT_MARK, SUITS, type PlayingCard, type Suit } from "@/lib/table-games/cards";
import { backgammonLegalMoves, type BackgammonState } from "@/lib/table-games/backgammon";
import { checkersLegalMoves, type CheckersState } from "@/lib/table-games/checkers";
import { chessLegalMoves, chessPieceGlyph, type ChessState } from "@/lib/table-games/chess";
import { euchreLegalCards, type EuchreState } from "@/lib/table-games/euchre";
import { heartsLegalCards, type HeartsState } from "@/lib/table-games/hearts";
import { TABLE_GAME_TITLES, type TableGameId } from "@/lib/table-games/ids";
import { pinochleLegalCards, type PinochleState } from "@/lib/table-games/pinochle";
import { TABLE_GAME_RULES } from "@/lib/table-games/rules";
import { seatsAroundTable } from "@/lib/table-games/seat-layout";
import { tableGameScoreLabel, type TableGameAction, type TableGameState } from "@/lib/table-games/session";
import { spadesLegalCards, type SpadesState } from "@/lib/table-games/spades";
import { SEAT_NAMES } from "@/lib/table-games/trick";
import { UR_TABLE_LOOK } from "@/lib/table-games/ur-look";

type Props = { gameId: TableGameId };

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

function CardBack({ count, compact }: { count?: number; compact?: boolean }) {
  return (
    <View style={[styles.cardBack, compact ? styles.cardCompact : null]}>
      <Text pointerEvents="none" style={styles.cardBackMark}>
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
      <Text pointerEvents="none" style={[styles.cardRank, { color: ink }]}>
        {card.rank}
      </Text>
      <Text pointerEvents="none" style={[styles.cardSuit, { color: ink }]}>
        {SUIT_MARK[card.suit]}
      </Text>
    </View>
  );
}

function CardRow({
  cards,
  legalIds,
  selected,
  onPress,
  compact,
  nowrap,
}: {
  cards: PlayingCard[];
  legalIds?: Set<string>;
  selected?: Set<string>;
  onPress?: (card: PlayingCard) => void;
  compact?: boolean;
  nowrap?: boolean;
}) {
  return (
    <View style={[styles.cardRow, nowrap ? styles.cardRowNowrap : null]}>
      {cards.map((card) => {
        const legal = !legalIds || legalIds.has(card.id);
        const picked = selected?.has(card.id);
        return (
          <AppPressable key={card.id} disabled={!onPress || !legal} onPress={() => onPress?.(card)}>
            <CardFace card={card} picked={picked} dim={!legal} compact={compact} />
          </AppPressable>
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

function OpponentCards({ count, compact, stacked }: { count: number; compact?: boolean; stacked?: boolean }) {
  if (count <= 0) return null;
  const shown = Math.min(stacked ? 3 : 5, count);
  return (
    <View style={stacked ? styles.sideCardFan : styles.backFan}>
      {Array.from({ length: shown }).map((_, index) => (
        <View key={index} style={stacked && index > 0 ? styles.sideCardOverlap : null}>
          <CardBack compact={compact} count={index === 0 ? count : undefined} />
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
}: {
  mySeat: number;
  seats: SeatInfo[];
  counts: number[];
  sittingOut?: number | null;
  center: ReactNode;
  nearCards: ReactNode;
  nearActions?: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const tableSize = Math.min(440, Math.max(248, width - 48));
  const compact = tableSize < 380;
  const around = seatsAroundTable(mySeat, 4);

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

  const opponentFront = (seat: number, stacked?: boolean) => (
    <>
      {sittingOut === seat ? <Text style={styles.tableCopy}>Out</Text> : null}
      {sittingOut !== seat ? <OpponentCards count={counts[seat] ?? 0} compact={compact} stacked={stacked} /> : null}
    </>
  );

  return (
    <View style={styles.squareStage}>
      <View style={[styles.squareTable, { width: tableSize, height: tableSize }]}>
        <View style={styles.seatTop}>
          {portraitFor(around.across)}
          {opponentFront(around.across)}
        </View>
        <View style={styles.seatLeft}>
          {portraitFor(around.left)}
          {opponentFront(around.left, true)}
        </View>
        <View style={styles.seatRight}>
          {opponentFront(around.right, true)}
          {portraitFor(around.right)}
        </View>
        <View style={[styles.squareCenter, compact ? styles.squareCenterCompact : null]}>{center}</View>
        <View style={styles.seatBottom}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ maxWidth: tableSize - 24 }}
            contentContainerStyle={styles.nearCards}
          >
            {nearCards}
          </ScrollView>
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
      <View style={styles.tableCenter}>{board}</View>
      <SeatPortrait look={nearInfo?.look} name="You" computer={nearInfo?.kind === "computer"} />
    </View>
  );
}

export function TableGamePanel({ gameId }: Props) {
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
  const [viewTab, setViewTab] = useState<"rules" | "play">("rules");
  const [passPick, setPassPick] = useState<string[]>([]);
  const [chessFrom, setChessFrom] = useState<number | null>(null);
  const [checkersPath, setCheckersPath] = useState<number[]>([]);
  const [bgFrom, setBgFrom] = useState<number | null>(null);

  useEffect(() => {
    if (query.data?.viewTab) setViewTab(query.data.viewTab);
  }, [query.data?.viewTab, gameId]);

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
    <View style={{ gap: 10, marginHorizontal: 16 }}>
      <View style={styles.tabRow}>
        <ActionBtn label="Rules" onPress={() => setView("rules")} />
        <ActionBtn label="Play" onPress={() => setView("play")} />
        <ActionBtn label="New game" onPress={() => act({ kind: "new" })} />
      </View>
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
                    const myColor = mySeat === 1 ? "b" : "w";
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
                    const mySide = mySeat === 1 ? "b" : "r";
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
            <CardRow
              compact={compact}
              nowrap
              cards={state.hands[seat] ?? []}
              selected={new Set(passPick)}
              onPress={(card) => {
                setPassPick(
                  passPick.includes(card.id) ? passPick.filter((id) => id !== card.id) : [...passPick, card.id].slice(0, 3),
                );
              }}
            />
          ) : (
            <CardRow
              compact={compact}
              nowrap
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
          <CardRow
            compact={width < 420}
            nowrap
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
        center={
          <View style={{ alignItems: "center", gap: 6 }}>
            <Text style={styles.tableCopy}>
              Upcard {state.upcard.rank}
              {SUIT_MARK[state.upcard.suit]}
              {state.trump ? ` · Trump ${state.trump}` : ""}
            </Text>
            <CardFace card={state.upcard} />
            {state.kitty.length > 1 ? (
              <View style={styles.backFan}>
                {state.kitty.slice(1).map((card) => (
                  <CardBack key={card.id} compact />
                ))}
              </View>
            ) : null}
            <TrickLine trick={state.trick} mySeat={mySeat} />
          </View>
        }
        nearCards={
          <CardRow
            compact={width < 420}
            nowrap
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
          <CardRow
            compact={width < 420}
            nowrap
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

function TrickLine({ trick, mySeat }: { trick: Array<{ seat: 0 | 1 | 2 | 3; card: PlayingCard }>; mySeat: number }) {
  if (!trick.length) return <Text style={styles.tableCopy}>No card in the middle yet.</Text>;
  const around = seatsAroundTable(mySeat, 4);
  const labelFor = (seat: number) => {
    if (seat === around.near) return "You";
    if (seat === around.right) return "Right";
    if (seat === around.across) return "Across";
    return "Left";
  };
  return (
    <View style={styles.trickRow}>
      {trick.map((play) => (
        <View key={`${play.seat}-${play.card.id}`} style={styles.trickSeat}>
          <Text style={styles.seatName}>{labelFor(play.seat)}</Text>
          <CardFace card={play.card} compact />
        </View>
      ))}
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
  const size = Math.min(320, Math.max(240, width - 72));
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
  const size = Math.min(320, Math.max(240, width - 72));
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
  const mySide = mySeat === 1 ? "b" : "w";
  return (
    <View style={{ gap: 8 }}>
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
  cardRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center" },
  cardRowNowrap: { flexWrap: "nowrap" },
  cardFace: {
    width: 48,
    height: 68,
    borderRadius: 8,
    borderWidth: 2,
    padding: 4,
    justifyContent: "space-between",
  },
  cardCompact: { width: 36, height: 52 },
  cardRank: { fontWeight: "800", fontSize: 14 },
  cardSuit: { fontWeight: "800", fontSize: 18, alignSelf: "flex-end" },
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
  cardBackMark: { color: UR_TABLE_LOOK.gold, fontWeight: "800", fontSize: 16 },
  cardBackCount: { color: UR_TABLE_LOOK.goldSoft, fontSize: 11, fontWeight: "700" },
  squareStage: { alignItems: "center", gap: 8, width: "100%" },
  squareTable: {
    alignSelf: "center",
    borderRadius: 28,
    borderWidth: 4,
    borderColor: UR_TABLE_LOOK.gold,
    backgroundColor: UR_TABLE_LOOK.indigo,
    position: "relative",
    overflow: "hidden",
  },
  seatTop: {
    position: "absolute",
    top: 8,
    left: 56,
    right: 56,
    alignItems: "center",
    gap: 4,
    zIndex: 2,
  },
  seatBottom: {
    position: "absolute",
    bottom: 8,
    left: 8,
    right: 8,
    alignItems: "center",
    gap: 4,
    zIndex: 2,
  },
  seatLeft: {
    position: "absolute",
    left: 6,
    top: 72,
    bottom: 88,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    zIndex: 2,
  },
  seatRight: {
    position: "absolute",
    right: 6,
    top: 72,
    bottom: 88,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    zIndex: 2,
  },
  squareCenter: {
    position: "absolute",
    top: "32%",
    left: "28%",
    right: "28%",
    bottom: "34%",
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
    top: "34%",
    left: "30%",
    right: "30%",
    bottom: "36%",
  },
  nearCards: { alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 4 },
  nearActions: { alignItems: "center", gap: 6, width: "100%" },
  boardTable: {
    borderRadius: 28,
    borderWidth: 4,
    borderColor: UR_TABLE_LOOK.gold,
    backgroundColor: UR_TABLE_LOOK.indigo,
    padding: 12,
    gap: 10,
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
  },
  backFan: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 2, maxWidth: 160 },
  sideCardFan: { flexDirection: "column", alignItems: "center", maxHeight: 120 },
  sideCardOverlap: { marginTop: -34 },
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
  trickSeat: { alignItems: "center", gap: 4 },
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
  point: { width: 52, minHeight: 72, borderWidth: 1, borderRadius: 8, padding: 4, alignItems: "center" },
  checkerStack: { alignItems: "center", gap: 2, marginTop: 4 },
  pip: { width: 16, height: 16, borderRadius: 8, borderWidth: 1 },
});
