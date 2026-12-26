require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*', methods: ['GET', 'POST'] } });

const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const CARD_POINTS = { '6': 0, '7': 0, '8': 0, '9': 0, '10': 10, 'J': 2, 'Q': 3, 'K': 4, 'A': 11 };
const CARD_WEIGHTS = { '6': 1, '7': 2, '8': 3, '9': 4, 'J': 5, 'Q': 6, 'K': 7, '10': 8, 'A': 9 };

const games = new Map();

function createDeck() {
  const deck = [];
  for (const suit of SUITS) for (const rank of RANKS) {
    deck.push({
      suit, rank, points: CARD_POINTS[rank],
      isQueenOfSpades: suit === 'spades' && rank === 'Q',
      isSevenOfClubs: suit === 'clubs' && rank === '7'
    });
  }
  return deck;
}

function shuffle(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function isQueenMode(gs) { return gs.mode === 'team' && gs.subMode === 'queen'; }

function canBeat(a, d, trumpSuit, subMode = 'normal', mode = 'solo') {
  if (!a || !d) return false;
  if (mode === 'team' && subMode === 'queen') {
    if (a.isQueenOfSpades) return !!d.isSevenOfClubs;
    if (d.isQueenOfSpades) return !a.isSevenOfClubs;
  }
  if (a.suit === d.suit) return CARD_WEIGHTS[d.rank] > CARD_WEIGHTS[a.rank];
  if (d.suit === trumpSuit && a.suit !== trumpSuit) return true;
  return false;
}

function createGameState(tableId) {
  return {
    tableId, mode: 'solo', subMode: 'normal', goatLimit: 12,
    botDifficulty: 'medium',
    playedCards: [],
    players: [], deck: [], trumpCard: null, trumpSuit: '',
    teamGoatPoints: { A: 0, B: 0 },
    currentTurnIdx: 0,
    trick: { active: false, leadSuit: null, requiredCount: 0, attackerIdx: 0, topPlayerIdx: 0,
      currentTopCards: [], circle: 1, actedInCircle: new Set(), discardedIds: new Set(),
      tableCards: [], actionIndex: 0 },
    isBotThinking: false, botTimer: null, gameOver: false, winnerId: null, roundNumber: 0, log: ''
  };
}

function initPlayers(gs, humanId = '12345', humanName = 'Тестовый Игрок') {
  if (gs.botTimer) { clearTimeout(gs.botTimer); gs.botTimer = null; }
  // 0: Ты, 1: Робот 1, 2: Робот 2, 3: Робот 3
  // В team: (0,2) vs (1,3)
  gs.players = [
    { id: String(humanId), name: humanName, hand: [], roundPoints: 0, goatPoints: 0, isBot: false, hasTrick: false, isActive: true, team: 'A' },
    { id: 'bot_1', name: 'Робот 1', hand: [], roundPoints: 0, goatPoints: 0, isBot: true, hasTrick: false, isActive: true, team: 'B' },
    { id: 'bot_2', name: 'Робот 2', hand: [], roundPoints: 0, goatPoints: 0, isBot: true, hasTrick: false, isActive: true, team: 'A' },
    { id: 'bot_3', name: 'Робот 3', hand: [], roundPoints: 0, goatPoints: 0, isBot: true, hasTrick: false, isActive: true, team: 'B' }
  ];
  gs.teamGoatPoints = { A: 0, B: 0 };
  gs.roundNumber = 0;
  gs.gameOver = false;
  gs.winnerId = null;
}

function resetTrick(gs) {
  gs.trick = { active: false, leadSuit: null, requiredCount: 0, attackerIdx: 0, topPlayerIdx: 0,
    currentTopCards: [], circle: 1, actedInCircle: new Set(), discardedIds: new Set(),
    tableCards: [], actionIndex: 0 };
}

function activePlayers(gs) { return gs.players.filter(p => p.isActive); }

function getNextClockwise(gs, fromIdx, minCards = 0, skipIds = null) {
  const n = gs.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIdx + step) % n;
    const p = gs.players[idx];
    if (!p || !p.isActive) continue;
    if (skipIds && skipIds.has(p.id)) continue;
    if (p.hand.length < minCards) continue;
    return idx;
  }
  return -1;
}

function startNewRound(gs, forcedStarterIdx = null) {
  if (gs.botTimer) {
    clearTimeout(gs.botTimer);
    gs.botTimer = null;
  }
  gs.isBotThinking = false;
  resetTrick(gs);
  gs.playedCards = [];

  gs.players.forEach(p => {
    p.hand = [];
    p.roundPoints = 0;
    p.hasTrick = false;
  });

  gs.deck = shuffle(createDeck());
  const active = activePlayers(gs);
  active.forEach(p => {
    p.hand = gs.deck.splice(0, 6);
  });

  if (gs.deck.length > 0) {
    gs.trumpCard = gs.deck[gs.deck.length - 1];
    gs.trumpSuit = gs.trumpCard.suit;
  } else {
    gs.trumpCard = null;
    gs.trumpSuit = '';
  }

  let starterIdx;
  if (
    forcedStarterIdx !== null &&
    forcedStarterIdx >= 0 &&
    gs.players[forcedStarterIdx]?.isActive
  ) {
    starterIdx = forcedStarterIdx;
  } else {
    let minWeight = 999;
    starterIdx = active[0] ? gs.players.indexOf(active[0]) : 0;
    active.forEach(p => {
      const pIdx = gs.players.indexOf(p);
      p.hand.forEach(c => {
        if (c.suit === gs.trumpSuit && CARD_WEIGHTS[c.rank] < minWeight) {
          minWeight = CARD_WEIGHTS[c.rank];
          starterIdx = pIdx;
        }
      });
    });
  }

  gs.currentTurnIdx = starterIdx;
  gs.roundNumber += 1;
}

function replenishHands(gs, starterIdx) {
  const n = gs.players.length;
  const order = [];
  for (let i = 0; i < n; i++) {
    const idx = (starterIdx + i) % n;
    const p = gs.players[idx];
    if (p && p.isActive) order.push(idx);
  }
  if (!order.length) return;
  const activeCount = order.length;
  while (gs.deck.length >= activeCount) {
    let progress = false;
    for (const idx of order) {
      const p = gs.players[idx];
      if (p.hand.length < 6 && gs.deck.length > 0) { p.hand.push(gs.deck.shift()); progress = true; }
    }
    if (!progress) break;
  }
}

function resolveRound(gs) {
  const active = activePlayers(gs);
  if (active.length < 2) return { winner: null, penalties: [], eliminated: [], gameOver: false };

  if (gs.mode === 'team') {
    const teamA = active.filter(p => p.team === 'A');
    const teamB = active.filter(p => p.team === 'B');
    const teamAPoints = teamA.reduce((s, p) => s + p.roundPoints, 0);
    const teamBPoints = teamB.reduce((s, p) => s + p.roundPoints, 0);
    const winnerTeam = teamAPoints >= teamBPoints ? 'A' : 'B';
    const loserTeam = winnerTeam === 'A' ? 'B' : 'A';
    const loserPoints = winnerTeam === 'A' ? teamBPoints : teamAPoints;
    let penalty = loserPoints === 0 ? 6 : (loserPoints <= 30 ? 4 : 2);
    gs.teamGoatPoints[loserTeam] += penalty;
    const message = `Раунд ${gs.roundNumber}: Команда ${winnerTeam} победила (${teamAPoints} vs ${teamBPoints}). Команда ${loserTeam} получает +${penalty}🐐 (всего ${gs.teamGoatPoints[loserTeam]}/${gs.goatLimit}).`;
    const gameOver = gs.teamGoatPoints[loserTeam] >= gs.goatLimit;
    return { winner: null, penalties: [{ team: loserTeam, penalty, points: loserPoints }], eliminated: [], winnerTeam, message, gameOver };
  }

  // Solo
  let winner = active[0];
  active.forEach(p => { if (p.roundPoints > winner.roundPoints) winner = p; });
  const penalties = [];
  active.forEach(p => {
    if (p.id === winner.id) return;
    let penalty = p.roundPoints === 0 ? 6 : (p.roundPoints <= 30 ? 4 : 2);
    p.goatPoints += penalty;
    penalties.push({ id: p.id, name: p.name, roundPoints: p.roundPoints, penalty, totalGoat: p.goatPoints });
  });
  const eliminated = [];
  active.forEach(p => {
    if (p.goatPoints >= gs.goatLimit) { p.isActive = false; eliminated.push({ id: p.id, name: p.name, goatPoints: p.goatPoints }); }
  });
  return { winner, penalties, eliminated, gameOver: false };
}

function resolveTrick(gs) {
  if (!gs.trick.tableCards.length) return null;

  const winnerIdx = gs.trick.topPlayerIdx;
  const winner = gs.players[winnerIdx] || gs.players[0];

  const allPoints = gs.trick.tableCards.reduce((sum, item) => sum + item.card.points, 0);
  if (winner) {
    winner.roundPoints += allPoints;
    if (gs.trick.tableCards.length > 0) winner.hasTrick = true;
  }

  gs.trick.tableCards.forEach(tc => gs.playedCards.push(tc.card));

  resetTrick(gs);
  replenishHands(gs, winnerIdx);

  const active = activePlayers(gs);

  const withCards = active.filter(p => p.hand.length > 0);
  if (withCards.length === 1) {
    const solo = withCards[0];
    const pts = solo.hand.reduce((sum, c) => sum + c.points, 0);
    solo.roundPoints += pts;
    solo.hasTrick = true;
    solo.hand = [];
  }

  const allEmpty = active.length > 0 && active.every(p => p.hand.length === 0);

  if (allEmpty) {
    if (gs.deck.length > 0 && winner) {
      const leftPts = gs.deck.reduce((s, c) => s + c.points, 0);
      winner.roundPoints += leftPts;
      gs.deck = [];
      gs.trumpCard = null;
    }

    const roundResult = resolveRound(gs);

    let roundWinnerIdx = -1;
    if (gs.mode === 'team' && roundResult.winnerTeam) {
      const winners = activePlayers(gs).filter(p => p.team === roundResult.winnerTeam);
      if (winners.length) {
        let best = winners[0];
        winners.forEach(p => { if (p.roundPoints > best.roundPoints) best = p; });
        roundWinnerIdx = gs.players.indexOf(best);
      }
    } else if (roundResult.winner) {
      roundWinnerIdx = gs.players.indexOf(roundResult.winner);
    }

    if (gs.mode === 'team') {
      if (roundResult.gameOver) {
        gs.gameOver = true;
        gs.winnerId = roundResult.winnerTeam === 'A' ? 'TEAM_A' : 'TEAM_B';
        return {
          type: 'game_over',
          msg: `${roundResult.message} 🏆 Победитель матча: Команда ${roundResult.winnerTeam}!`
        };
      }
      startNewRound(gs, roundWinnerIdx);
      return {
        type: 'round_ended',
        msg: `${roundResult.message} Первый ход: ${gs.players[gs.currentTurnIdx]?.name || '—'}.`
      };
    }

    let msg = `Раунд ${gs.roundNumber} завершён. Победитель раунда: ${roundResult.winner?.name || '—'}.`;
    if (roundResult.penalties.length) {
      msg += ` Штрафы: ${roundResult.penalties.map(p => `${p.name} +${p.penalty} (было ${p.roundPoints} оч.)`).join('; ')}.`;
    }
    if (roundResult.eliminated.length) {
      msg += ` Выбыли: ${roundResult.eliminated.map(e => `${e.name} (${e.goatPoints}🐐)`).join(', ')}.`;
    }

    const remaining = activePlayers(gs);
    if (remaining.length <= 1) {
      gs.gameOver = true;
      gs.winnerId = remaining[0]?.id || null;
      return {
        type: 'game_over',
        msg: `${msg} 🏆 Победитель матча: ${remaining[0]?.name || '—'}`
      };
    }

    startNewRound(gs, roundWinnerIdx);
    msg += ` Первый ход: ${gs.players[gs.currentTurnIdx]?.name || '—'}.`;
    return { type: 'round_ended', msg };
  }

  let nextStarterIdx = winnerIdx;
  if (!gs.players[nextStarterIdx]?.isActive || gs.players[nextStarterIdx].hand.length === 0) {
    const next = getNextClockwise(gs, winnerIdx, 1);
    if (next !== -1) nextStarterIdx = next;
  }

  gs.currentTurnIdx = nextStarterIdx;
  return {
    type: 'trick_resolved',
    msg: `БИТО! Взятку забрал ${winner.name} (+${allPoints} оч.). Следующий ход: ${gs.players[nextStarterIdx]?.name}`
  };
}

function queenRestricted(gs, player, cards) {
  if (!isQueenMode(gs)) return false;
  if (!cards.some(c => c.isQueenOfSpades)) return false;
  return player.hand.some(c => !c.isQueenOfSpades);
}

function applyQueenPenalty(gs, qOwnerIdx, qOwner) {
  const penalty = qOwner.hasTrick ? 4 : 6;
  if (gs.mode === 'team') {
    const team = gs.players[qOwnerIdx]?.team || 'A';
    gs.teamGoatPoints[team] += penalty;
    gs.log = `Дама пик поймана 7♣! Команда ${team} получает +${penalty}🐐 (всего ${gs.teamGoatPoints[team]})`;
  } else {
    qOwner.goatPoints += penalty;
    gs.log = `Дама пик поймана 7♣! ${qOwner.name} получает +${penalty}🐐 (всего ${qOwner.goatPoints})`;
  }
}

function playCards(gs, playerIdx, cardIndexes = [], isDiscard = false) {
  if (gs.gameOver) return null;
  if (gs.currentTurnIdx !== playerIdx) return null;
  const player = gs.players[playerIdx];
  if (!player || !player.isActive) return null;

  // ===== АТАКА =====
  if (!gs.trick.active) {
    if (isDiscard) return null;
    if (!Array.isArray(cardIndexes) || cardIndexes.length === 0) return null;
    const uniqueIdx = [...new Set(cardIndexes)].filter(i => i >= 0 && i < player.hand.length);
    if (!uniqueIdx.length) return null;
    const cards = uniqueIdx.map(i => player.hand[i]);
    const leadSuit = cards[0].suit;
    const N = cards.length;
    if (!cards.every(c => c.suit === leadSuit)) return null;
    if (queenRestricted(gs, player, cards)) return null;

    const active = activePlayers(gs);
    const others = active.filter(p => p !== player && p.hand.length > 0);
    if (!others.length) return null;
    const minOther = Math.min(...others.map(p => p.hand.length));
    if (N > minOther) return null;

    const sortedIdx = [...uniqueIdx].sort((a, b) => b - a);
    sortedIdx.forEach(i => player.hand.splice(i, 1));

    gs.trick.active = true;
    gs.trick.leadSuit = leadSuit;
    gs.trick.requiredCount = N;
    gs.trick.attackerIdx = playerIdx;
    gs.trick.topPlayerIdx = playerIdx;
    gs.trick.currentTopCards = cards;
    gs.trick.circle = 1;
    gs.trick.actedInCircle = new Set([player.id]);
    gs.trick.discardedIds = new Set();
    gs.trick.actionIndex = 1;
    gs.trick.tableCards = cards.map(c => ({ card: c, playerId: player.id, circle: 1, actionIndex: 1, discarded: false }));

    const nextIdx = getNextClockwise(gs, playerIdx, N, gs.trick.actedInCircle);
    if (nextIdx === -1) return resolveTrick(gs);
    gs.currentTurnIdx = nextIdx;
    return { type: 'attack', msg: `${player.name} походил ${N} карт(ами)` };
  }

  // ===== ЗАПРЕТ БИТЬ ТЕМ, КТО СБРАСЫВАЛ В ПРЕДЫДУЩИХ КРУГАХ =====
  if (gs.trick.discardedIds.has(player.id)) {
    isDiscard = true;
  }

  const N = gs.trick.requiredCount;
  const isOpeningCircle = (gs.trick.actedInCircle.size === 0 && playerIdx === gs.trick.attackerIdx);

  // Открывающий круг 2+ не может/не хочет бить → взятка закрывается
  if (isOpeningCircle && isDiscard) return resolveTrick(gs);

  let chosenCards = [];
  if (isDiscard) {
    let available = player.hand.map((c, i) => ({ c, i }));
    if (Array.isArray(cardIndexes) && cardIndexes.length === N) {
      const uniqueIdx = [...new Set(cardIndexes)].filter(i => i >= 0 && i < player.hand.length);
      if (uniqueIdx.length === N) available = uniqueIdx.map(i => ({ c: player.hand[i], i }));
    }
    if (available.length < N) return null;
    if (isQueenMode(gs)) {
      const nonQ = available.filter(x => !x.c.isQueenOfSpades);
      if (nonQ.length >= N) available = nonQ;
    }
    if (available.length > N) {
      available.sort((a, b) => (a.c.points - b.c.points) || (CARD_WEIGHTS[a.c.rank] - CARD_WEIGHTS[b.c.rank]));
      available = available.slice(0, N);
    }
    chosenCards = available.map(x => ({ card: x.c, idx: x.i }));
  } else {
    if (!Array.isArray(cardIndexes) || cardIndexes.length !== N) return null;
    const uniqueIdx = [...new Set(cardIndexes)].filter(i => i >= 0 && i < player.hand.length);
    if (uniqueIdx.length !== N) return null;
    const cards = uniqueIdx.map(i => player.hand[i]);
    if (queenRestricted(gs, player, cards)) return null;
    chosenCards = uniqueIdx.map(i => ({ card: player.hand[i], idx: i }));
  }

  let allBeat = !isDiscard;
  if (allBeat) allBeat = chosenCards.every((x, i) => canBeat(gs.trick.currentTopCards[i], x.card, gs.trumpSuit, gs.subMode, gs.mode));

  // Атакующий в круге 2+ не побил все карты → взятка закрывается без сброса
  if (isOpeningCircle && !allBeat) return resolveTrick(gs);

  // В круге 2+ не атакующий: если не все бьют — превращаем в сброс
  if (!isOpeningCircle && gs.trick.circle > 1 && !isDiscard && !allBeat) { isDiscard = true; allBeat = false; }

  const sortedIdx = chosenCards.map(x => x.idx).sort((a, b) => b - a);
  sortedIdx.forEach(i => player.hand.splice(i, 1));
  const playedCards = chosenCards.map(x => x.card);
  const prevTopIdx = gs.trick.topPlayerIdx;

  if (isQueenMode(gs) && allBeat) {
    for (let i = 0; i < N; i++) {
      if (gs.trick.currentTopCards[i]?.isQueenOfSpades && playedCards[i]?.isSevenOfClubs) {
        applyQueenPenalty(gs, prevTopIdx, gs.players[prevTopIdx]);
      }
    }
  }

  if (allBeat) { gs.trick.currentTopCards = playedCards; gs.trick.topPlayerIdx = playerIdx; }
  else { gs.trick.discardedIds.add(player.id); }

  gs.trick.actionIndex += 1;
  const actionIdx = gs.trick.actionIndex;
  const circleNum = gs.trick.circle;
  playedCards.forEach(c => { gs.trick.tableCards.push({ card: c, playerId: player.id, circle: circleNum, actionIndex: actionIdx, discarded: !allBeat }); });

  gs.trick.actedInCircle.add(player.id);
  const nextIdx = getNextClockwise(gs, playerIdx, N, gs.trick.actedInCircle);
  if (nextIdx !== -1) {
    gs.currentTurnIdx = nextIdx;
    return { type: allBeat ? 'defend' : 'discard', msg: `${player.name} ${allBeat ? 'побил' : 'сбросил'} ${N} карт(ами)` };
  }

  // Круг завершён
  if (gs.trick.topPlayerIdx === gs.trick.attackerIdx) return resolveTrick(gs);

  const attacker = gs.players[gs.trick.attackerIdx];
  if (!attacker || !attacker.isActive || attacker.hand.length < N) return resolveTrick(gs);

  gs.trick.circle += 1;
  gs.trick.actedInCircle = new Set();
  gs.currentTurnIdx = gs.trick.attackerIdx;
  return { type: 'new_circle', msg: `Круг ${gs.trick.circle}: ${attacker.name} должен перебить ${N} карт(ы) или взятка достанется ${gs.players[gs.trick.topPlayerIdx]?.name}` };
}

function findBotBeatingAssignment(gs, hand, targets) {
  const N = targets.length;
  if (hand.length < N) return null;
  const used = new Array(hand.length).fill(false);
  const assignment = new Array(N);
  const targetOrder = targets.map((t, idx) => ({ t, idx }))
    .sort((a, b) => hand.filter(c => canBeat(a.t, c, gs.trumpSuit, gs.subMode, gs.mode)).length
      - hand.filter(c => canBeat(b.t, c, gs.trumpSuit, gs.subMode, gs.mode)).length);

  function backtrack(pos) {
    if (pos === N) return true;
    const { t, idx } = targetOrder[pos];
    const candidates = [];
    for (let i = 0; i < hand.length; i++) {
      if (used[i]) continue;
      const c = hand[i];
      if (!canBeat(t, c, gs.trumpSuit, gs.subMode, gs.mode)) continue;
      if (isQueenMode(gs) && c.isQueenOfSpades && hand.some(hc => !hc.isQueenOfSpades)) continue;
      candidates.push({ i, c });
    }
    candidates.sort((a, b) => {
      const aT = a.c.suit === gs.trumpSuit ? 1 : 0;
      const bT = b.c.suit === gs.trumpSuit ? 1 : 0;
      if (aT !== bT) return aT - bT;
      return (a.c.points - b.c.points) || (CARD_WEIGHTS[a.c.rank] - CARD_WEIGHTS[b.c.rank]);
    });
    for (const cand of candidates) {
      used[cand.i] = true;
      assignment[idx] = cand.i;
      if (backtrack(pos + 1)) return true;
      used[cand.i] = false;
      assignment[idx] = undefined;
    }
    return false;
  }
  return backtrack(0) ? assignment : null;
}

// ===== Вспомогательные функции для умных ботов =====
function countRemainingTrumps(gs, bot) {
  const playedCards = gs.playedCards || [];
  const total = 9;
  const played = playedCards.filter(c => c.suit === gs.trumpSuit).length;
  const mine = bot.hand.filter(c => c.suit === gs.trumpSuit).length;
  return Math.max(0, total - played - mine);
}

function trickPoints(gs) {
  return gs.trick.currentTopCards.reduce((s, c) => s + c.points, 0);
}

function teamOf(gs, idx) {
  return gs.players[idx]?.team || 'A';
}

function isPartnerIdx(gs, idxA, idxB) {
  if (gs.mode !== 'team') return false;
  if (idxA === idxB) return true;
  return teamOf(gs, idxA) === teamOf(gs, idxB);
}

function chooseSmartDiscard(gs, bot, intoPartnerTrick) {
  const N = gs.trick.active ? gs.trick.requiredCount : 1;
  const hand = bot.hand;
  if (hand.length < N) return { isDiscard: true };

  let available = hand.map((c, i) => ({ c, i }));

  if (isQueenMode(gs)) {
    const nonQ = available.filter(x => !x.c.isQueenOfSpades);
    if (nonQ.length >= N) available = nonQ;
  }

  if (available.length > N) {
    available.sort((a, b) => {
      const aTrump = a.c.suit === gs.trumpSuit ? 1 : 0;
      const bTrump = b.c.suit === gs.trumpSuit ? 1 : 0;

      if (intoPartnerTrick) {
        if (a.c.points !== b.c.points) return b.c.points - a.c.points;
        return bTrump - aTrump;
      } else {
        if (aTrump !== bTrump) return aTrump - bTrump;
        if (a.c.points !== b.c.points) return a.c.points - b.c.points;
        return CARD_WEIGHTS[a.c.rank] - CARD_WEIGHTS[b.c.rank];
      }
    });
    available = available.slice(0, N);
  }

  return { isDiscard: true, cardIndexes: available.map(x => x.i) };
}

function chooseBotAction(gs, bot) {
  const hand = bot.hand;
  if (!hand.length) return null;
  const difficulty = gs.botDifficulty || 'medium';
  const botIdx = gs.players.indexOf(bot);
  const isTeam = gs.mode === 'team';

  // ===== АТАКА =====
  if (!gs.trick.active) {
    const active = activePlayers(gs);
    const others = active.filter(p => p !== bot && p.hand.length > 0);
    if (!others.length) return null;
    const minOther = Math.min(...others.map(p => p.hand.length));
    const maxAttack = Math.max(1, minOther);

    let pool = hand.map((c, i) => ({ c, i }));
    if (isQueenMode(gs)) {
      const nonQ = pool.filter(x => !x.c.isQueenOfSpades);
      if (nonQ.length) pool = nonQ;
    }

    if (difficulty === 'easy') {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return { cardIndexes: [pick.i] };
    }

    // Ищем 2+ дешёвых некозырных одной масти
    const bySuit = {};
    pool.forEach(item => {
      if (item.c.suit === gs.trumpSuit) return; // козыри в навал не берём
      if (!bySuit[item.c.suit]) bySuit[item.c.suit] = [];
      bySuit[item.c.suit].push(item);
    });

    const isCheap = (c) => CARD_WEIGHTS[c.rank] <= 6;

    let bestGroup = null;
    let bestLen = 0;
    for (const suit of Object.keys(bySuit)) {
      const cheap = bySuit[suit].filter(x => isCheap(x.c));
      if (cheap.length >= 2 && cheap.length > bestLen) {
        bestLen = cheap.length;
        bestGroup = cheap;
      }
    }

    if (bestGroup) {
      const sorted = [...bestGroup].sort((a, b) => CARD_WEIGHTS[a.c.rank] - CARD_WEIGHTS[b.c.rank]);
      const take = Math.min(sorted.length, maxAttack, difficulty === 'hard' ? 4 : 3);
      if (take >= 2) return { cardIndexes: sorted.slice(0, take).map(x => x.i) };
    }

    // Одиночная атака — самая дешёвая некозырная
    let fallback = pool.filter(x => x.c.suit !== gs.trumpSuit);
    if (!fallback.length) fallback = pool;
    fallback.sort((a, b) => CARD_WEIGHTS[a.c.rank] - CARD_WEIGHTS[b.c.rank]);
    return { cardIndexes: [fallback[0].i] };
  }

  // ===== ЗАЩИТА =====
  const N = gs.trick.requiredCount;
  if (hand.length < N) return { isDiscard: true };

  const topIdx = gs.trick.topPlayerIdx;
  const topIsPartner = isPartnerIdx(gs, botIdx, topIdx) && topIdx !== botIdx;

  if (gs.trick.discardedIds.has(bot.id)) {
    return chooseSmartDiscard(gs, bot, topIsPartner);
  }

  if (isTeam && topIsPartner && difficulty !== 'easy') {
    return chooseSmartDiscard(gs, bot, true);
  }

  const assignment = findBotBeatingAssignment(gs, hand, gs.trick.currentTopCards);
  if (!assignment) {
    return chooseSmartDiscard(gs, bot, topIsPartner);
  }

  const tPoints = trickPoints(gs);
  const usesHigh = assignment.some(i => {
    const c = hand[i];
    return c.suit === gs.trumpSuit || c.points >= 10;
  });

  const isEndgame = gs.deck.length === 0;
  const myRound = bot.roundPoints || 0;
  const myGoat = isTeam ? (gs.teamGoatPoints[bot.team] || 0) : (bot.goatPoints || 0);
  const danger = myGoat >= gs.goatLimit - 2;

  if (difficulty === 'easy') {
    if (Math.random() < 0.35) return chooseSmartDiscard(gs, bot, topIsPartner);
    return { cardIndexes: assignment };
  }

  // Если нужны козыри/10/A для победы, а взятка дешёвая — сбрасываем, но только если есть чем сбросить (не козыри)
  const cheapNonTrumpInHand = hand.some(c => c.suit !== gs.trumpSuit && c.points < 10);

  if (usesHigh && tPoints < 6 && !danger && !(isEndgame && myRound === 0) && cheapNonTrumpInHand) {
    return chooseSmartDiscard(gs, bot, topIsPartner);
  }

  return { cardIndexes: assignment };
}

function afterAction(gs, logMsg, eventType = null) {
  if (!gs.gameOver) {
    const next = gs.players[gs.currentTurnIdx];
    if (!next || !next.isActive || next.hand.length === 0) {
      const idx = getNextClockwise(gs, gs.currentTurnIdx, 1);
      if (idx !== -1) gs.currentTurnIdx = idx;
    }
  }
  broadcastState(gs, logMsg, eventType);
  if (gs.gameOver) return;
  const next = gs.players[gs.currentTurnIdx];
  if (next && next.isBot && next.isActive && next.hand.length > 0) scheduleBot(gs);
}

function scheduleBot(gs) {
  if (gs.gameOver) return;
  const active = gs.players[gs.currentTurnIdx];
  if (!active || !active.isBot || !active.isActive) return;
  if (active.hand.length === 0) {
    const idx = getNextClockwise(gs, gs.currentTurnIdx, 1);
    if (idx !== -1) { gs.currentTurnIdx = idx; const next = gs.players[idx]; if (next && next.isBot && next.isActive) scheduleBot(gs); }
    return;
  }
  if (gs.isBotThinking) return;
  gs.isBotThinking = true;
  broadcastState(gs, `Обдумывает ход: ${active.name}...`);
  if (gs.botTimer) clearTimeout(gs.botTimer);
  gs.botTimer = setTimeout(() => {
    gs.isBotThinking = false;
    if (gs.gameOver) return;
    const current = gs.players[gs.currentTurnIdx];
    if (!current || current.id !== active.id) return;
      const action = chooseBotAction(gs, current);
    let res = null;

    if (action.isDiscard) {
      res = playCards(gs, gs.currentTurnIdx, action.cardIndexes || [], true);
    } else if (action.cardIndexes && action.cardIndexes.length) {
      res = playCards(gs, gs.currentTurnIdx, action.cardIndexes, false);
    }

    if (!res) {
      const need = gs.trick.active ? gs.trick.requiredCount : 1;
      const fallbackIdx = current.hand.slice(0, Math.min(need, current.hand.length)).map((_, i) => i);
      if (fallbackIdx.length) res = playCards(gs, gs.currentTurnIdx, fallbackIdx, true);
    }

    if (res && res.type !== 'error') afterAction(gs, res.msg, res.type);
    }, 700 + Math.floor(Math.random() * 400));
}

function buildPayload(gs, logMessage, eventType) {
  const teamRoundPoints = {
    A: (gs.players[0]?.roundPoints || 0) + (gs.players[2]?.roundPoints || 0),
    B: (gs.players[1]?.roundPoints || 0) + (gs.players[3]?.roundPoints || 0)
  };
  return {
    tableId: gs.tableId, mode: gs.mode, subMode: gs.subMode, goatLimit: gs.goatLimit,
    deckCount: gs.deck.length, tableCards: gs.trick.tableCards, currentTopCards: gs.trick.currentTopCards,
    trickActive: gs.trick.active, requiredCount: gs.trick.requiredCount, leadSuit: gs.trick.leadSuit,
    circle: gs.trick.circle, roundNumber: gs.roundNumber,
    attackerId: gs.players[gs.trick.attackerIdx]?.id || null,
    topPlayerId: gs.players[gs.trick.topPlayerIdx]?.id || null,
	discardedIds: Array.from(gs.trick.discardedIds),
    currentTurnId: gs.players[gs.currentTurnIdx]?.id || null,
    playersInfo: gs.players.map(p => ({
      id: p.id, name: p.name, cardsCount: p.hand.length,
      roundPoints: p.roundPoints, goatPoints: p.goatPoints,
      isBot: p.isBot, hasTrick: p.hasTrick, isActive: p.isActive, team: p.team
    })),
    teamGoatPoints: gs.teamGoatPoints,
    teamRoundPoints,
    trumpCard: gs.trumpCard, trumpSuit: gs.trumpSuit,
    log: logMessage || gs.log || '',
    event: eventType, gameOver: gs.gameOver, winnerId: gs.winnerId
  };
}

function broadcastState(gs, logMessage, eventType = null) {
  io.to(gs.tableId).emit('gameStateUpdate', buildPayload(gs, logMessage, eventType));
  const human = gs.players[0];
  if (human) io.to(gs.tableId).emit('humanHandUpdate', { hand: human.hand });
}

io.on('connection', (socket) => {
  socket.on('requestStartGame', (payload = {}) => {
    const tableId = String(payload.tableId || 'default_table');
    const config = payload.config || {};
    const userId = String(payload.userId || '12345');
    const userName = payload.userName || 'Тестовый Игрок';
    socket.join(tableId);
    let gs = games.get(tableId);
    if (!gs) { gs = createGameState(tableId); games.set(tableId, gs); }
    gs.mode = config.mode === 'team' ? 'team' : 'solo';
    gs.subMode = (gs.mode === 'team' && config.subMode === 'queen') ? 'queen' : 'normal';
    const reqLimit = Number(config.goatLimit);
    gs.goatLimit = reqLimit === 24 ? 24 : 12;
	    gs.botDifficulty = config.botDifficulty === 'easy' || config.botDifficulty === 'hard'
      ? config.botDifficulty
      : 'medium';
    initPlayers(gs, userId, userName);
    startNewRound(gs);
    broadcastState(gs, `Матч начался! Раунд ${gs.roundNumber}. Играем до ${gs.goatLimit}🐐.`);
    const firstPlayer = gs.players[gs.currentTurnIdx];
    if (firstPlayer && firstPlayer.isBot && firstPlayer.isActive) scheduleBot(gs);
  });

  socket.on('humanMakeTurn', (data = {}) => {
    const tableId = String(data.tableId || 'default_table');
    const gs = games.get(tableId);
    if (!gs || gs.gameOver) return;
    const humanIdx = 0;
    const current = gs.players[gs.currentTurnIdx];
    if (!current || current.isBot) return;
    if (!gs.players[humanIdx] || !gs.players[humanIdx].isActive) return;
    const cardIndexes = Array.isArray(data.cardIndexes) ? data.cardIndexes : [];
    const isDiscard = !!data.isDiscard;
    if (!isDiscard && cardIndexes.length === 0) {
      socket.emit('gameStateUpdate', buildPayload(gs, 'Выбери карты для хода или нажми «СБРОС/НЕ МОГУ».'));
      return;
    }
    const res = playCards(gs, humanIdx, cardIndexes, isDiscard);
    if (!res) {
      socket.emit('gameStateUpdate', buildPayload(gs, 'Некорректный ход: проверь масть/количество карт.'));
      return;
    }
    if (res.type === 'error') { socket.emit('gameStateUpdate', buildPayload(gs, res.msg)); return; }
    afterAction(gs, res.msg, res.type);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`[ГОТОВО] Бэкенд запущен на порту ${PORT}`));