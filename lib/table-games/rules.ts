import type { TableGameId } from "./ids";

export type GameRules = {
  title: string;
  setup: string[];
  turnOrder: string[];
  legalMoves: string[];
  scoring: string[];
  ending: string[];
};

export const TABLE_GAME_RULES: Record<TableGameId, GameRules> = {
  pinochle: {
    title: "Pinochle",
    setup: [
      "Four seats. You sit at the bottom. Your partner sits across. The next player sits on the right, then the top, then the left.",
      "The deck has 48 cards: two copies of 9, jack, queen, king, 10, and ace in each suit.",
      "Each player gets 12 cards. There is no kitty.",
      "At the start of the game the deck is shuffled and each player draws one card. The highest card deals. A tie draws again.",
      "The next player after the dealer opens the bid. The lowest opening bid is 250.",
    ],
    turnOrder: [
      "Bidding goes to the right, then across, then left. A player may raise or pass. After three passes, the high bidder names trump.",
      "Each player then shows meld. Meld is scored before tricks.",
      "The high bidder leads the first trick. Play continues to the right, then across, then left.",
      "The winner of a trick leads the next trick.",
    ],
    legalMoves: [
      "You must follow the suit that was led if you can.",
      "If you cannot follow suit, you must play a trump if you have one.",
      "If you can beat the highest card so far, you must do so.",
      "Aces, 10s, kings, queens, jacks, and 9s of trump rank in that order. Off-suit cards use the same rank order.",
    ],
    scoring: [
      "Meld uses the usual partnership values: run 150, trump marriage 40, other marriage 20, pinochle 40, dix 10, aces around 100, kings around 80, queens around 60, jacks around 40.",
      "Each ace, 10, and king taken in tricks is worth 10. The last trick is worth 10. Trick points total 250.",
      "If the bidding team fails to make its bid, it scores minus the bid. The other team still scores its meld and tricks.",
    ],
    ending: [
      "A hand ends after 12 tricks. Scores are added.",
      "The first team to 1500 wins the game.",
    ],
  },
  euchre: {
    title: "Euchre",
    setup: [
      "Four seats. You sit at the bottom. Your partner sits across. The next player sits on the right, then the top, then the left.",
      "The deck has 24 cards: 9, 10, jack, queen, king, and ace in each suit.",
      "Each player gets 5 cards. Four cards stay in the kitty by the dealer: one card face up, three face down under it.",
      "At the start of the game the deck is shuffled and each player draws one card. The highest card deals. A tie draws again.",
    ],
    turnOrder: [
      "The player to the dealer's left speaks first. Players may order up the turned suit or pass.",
      "If the turned suit is ordered up, the dealer picks up that card and discards one card.",
      "If everyone passes, a second round lets a player name a different trump suit, or pass again.",
      "If all pass twice, the dealer must name trump. The player to the dealer's left leads the first trick. If that player sits out a lone hand, the following player leads. The winner of a trick leads the next.",
    ],
    legalMoves: [
      "The jack of trump is the right bower and is the highest trump. The jack of the same color is the left bower and counts as trump.",
      "You must follow the suit that was led. The left bower follows trump, not its printed suit.",
      "If you cannot follow, you may play any card.",
      "A player may go alone. The partner then sits out that hand.",
    ],
    scoring: [
      "The makers score 1 point for 3 or 4 tricks, and 2 points for all 5 tricks.",
      "If the makers take fewer than 3 tricks, they are euchred and the other team scores 2 points.",
      "A lone hand that takes all 5 tricks scores 4 points. A lone hand that takes 3 or 4 scores 1.",
    ],
    ending: [
      "A hand ends after 5 tricks.",
      "The first team to 10 points wins the game.",
    ],
  },
  spades: {
    title: "Spades",
    setup: [
      "Four seats. You sit at the bottom. Your partner sits across. The next player sits on the right, then the top, then the left.",
      "A full 52-card deck is dealt, 13 cards to each player.",
      "At the start of the game the deck is shuffled and each player draws one card. The highest card deals. A tie draws again.",
      "Spades are always trump.",
    ],
    turnOrder: [
      "Each player bids how many tricks they expect to take, from 0 to 13. A bid of 0 is nil.",
      "The next player after the dealer leads the first trick. The 2 of clubs is not required.",
      "Play goes to the right, then across, then left. The winner of a trick leads the next.",
      "Spades cannot be led until a spade has been played, unless the leader has only spades.",
    ],
    legalMoves: [
      "You must follow the suit that was led if you can.",
      "If you cannot follow, you may play any card, including a spade.",
      "The highest spade wins the trick. If no spade is played, the highest card of the suit led wins.",
    ],
    scoring: [
      "A team that makes its combined bid scores 10 points per bid trick, plus 1 point for each extra trick, called a bag.",
      "A team that misses its bid loses 10 points per bid trick.",
      "Ten bags cost 100 points, and the bag count then drops by 10.",
      "A made nil scores 100. A failed nil loses 100. Nil tricks still count toward the partner’s bid.",
    ],
    ending: [
      "A hand ends after 13 tricks.",
      "The first team to 500 wins. If both teams reach 500 on the same hand, the higher score wins.",
    ],
  },
  hearts: {
    title: "Hearts",
    setup: [
      "Four seats. You sit at the bottom. The next player sits on the right, then the top, then the left. Each player plays for themselves.",
      "A full 52-card deck is dealt, 13 cards to each player.",
      "At the start of the game the deck is shuffled and each player draws one card. The highest card deals. A tie draws again.",
      "There is no trump.",
    ],
    turnOrder: [
      "Before play, each player passes 3 cards. The pass goes left, then right, then across, then a hand with no pass.",
      "The player with the 2 of clubs leads it to start the first trick.",
      "Play goes to the right, then across, then left. The winner of a trick leads the next.",
      "Hearts cannot be led until a heart has been played, unless the leader has only hearts.",
    ],
    legalMoves: [
      "You must follow the suit that was led if you can.",
      "On the first trick, hearts and the queen of spades cannot be played unless that is all you have.",
      "If you cannot follow, you may play any card.",
    ],
    scoring: [
      "Each heart taken is 1 point. The queen of spades is 13 points. Other cards are 0.",
      "Low score is better. Points are added after each hand.",
      "If one player takes all 26 points, that player scores 0 and each other player scores 26. This is shooting the moon.",
    ],
    ending: [
      "A hand ends after 13 tricks.",
      "The game ends when any player reaches 100. The lowest score wins.",
    ],
  },
  chess: {
    title: "Chess",
    setup: [
      "The board is 8 by 8. You play White and sit at the bottom. The computer plays Black.",
      "Each side starts with 16 pieces: king, queen, two rooks, two bishops, two knights, and eight pawns.",
      "White’s queen starts on a light square on the left of the king. Black’s queen starts on a dark square.",
    ],
    turnOrder: [
      "Each player rolls a die. The higher roll plays White and moves first. A tie means both roll again.",
      "White moves first. Players then take turns moving one piece.",
      "A turn is one legal move, including castling or a capture.",
    ],
    legalMoves: [
      "The king moves one square in any direction. The queen moves any number of open squares in any straight line. The rook moves in straight lines. The bishop moves on diagonals. The knight jumps in an L shape.",
      "A pawn moves forward one square, or two from its start, and captures one square diagonally forward.",
      "Castling is allowed if the king and that rook have not moved, the squares between them are empty, and the king is not in check, does not pass through check, and does not land in check.",
      "En passant is allowed right after a pawn moves two squares past an enemy pawn.",
      "A pawn that reaches the last rank promotes to a queen, rook, bishop, or knight.",
      "You may not leave your king in check.",
    ],
    scoring: [
      "Chess is won by checkmate, not by counting pieces.",
      "A saved game still records whose turn it is and whether the game is over.",
    ],
    ending: [
      "The game ends in checkmate when the king is in check and no legal move can stop it.",
      "The game is a draw by stalemate, threefold repetition is not tracked in this table, or when neither side can mate.",
      "You may start a new game at any time. An unfinished game is saved on reload.",
    ],
  },
  checkers: {
    title: "Checkers",
    setup: [
      "The board is 8 by 8. Only the dark squares are used. You play red and sit at the bottom. The computer plays black.",
      "Each side starts with 12 men on the three rows closest to that player.",
    ],
    turnOrder: [
      "Each player rolls a die. The higher roll plays red and moves first. A tie means both roll again.",
      "Red moves first. Players then take turns.",
      "A turn is one quiet move or a full jump sequence.",
    ],
    legalMoves: [
      "A man moves one dark square diagonally forward.",
      "A king moves one dark square diagonally forward or backward.",
      "A jump goes over an adjacent enemy piece onto the empty square beyond. Jumps may continue if another jump is open.",
      "If a jump is available, you must jump.",
      "A man that reaches the far row becomes a king and the turn ends.",
    ],
    scoring: [
      "Checkers is won by taking or blocking all enemy pieces, not by a point total.",
      "The saved game records the board, whose turn it is, and whether the game is over.",
    ],
    ending: [
      "The game ends when a player has no pieces left or no legal move.",
      "You may start a new game at any time. An unfinished game is saved on reload.",
    ],
  },
  backgammon: {
    title: "Backgammon",
    setup: [
      "The board has 24 points. You play white and move from point 24 toward point 1. The computer plays black and moves the other way.",
      "Each side starts with 15 checkers: 2 on the 24-point, 5 on the 13-point, 3 on the 8-point, and 5 on the 6-point, mirrored for black.",
      "This table is a board game only. There is no betting and no cash play.",
    ],
    turnOrder: [
      "Each player rolls one die to see who goes first. The higher roll starts. A tie means both roll again.",
      "Each turn starts with a roll of two dice. Matching dice are played four times.",
      "You must use both dice if you can. If only one die can be used, you must use the higher die when that is possible.",
      "After you finish your moves, the computer rolls and plays.",
    ],
    legalMoves: [
      "A checker moves forward the number of points shown on a die.",
      "You may land on an empty point, a point you already hold, or a point with one enemy checker. That lone checker is hit and goes to the bar.",
      "You may not land on a point with two or more enemy checkers.",
      "If you have a checker on the bar, you must enter it before moving any other checker.",
      "You may bear off only after all 15 of your checkers are in your home board.",
    ],
    scoring: [
      "The first player to bear off all 15 checkers wins.",
      "This table does not use a doubling cube and does not keep a money score.",
    ],
    ending: [
      "The game ends when one side has borne off all 15 checkers.",
      "You may start a new game at any time. An unfinished game is saved on reload.",
    ],
  },
};
