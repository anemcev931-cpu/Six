import React, { useState, useEffect, useRef } from 'react';
import io from 'socket.io-client';

import RulesModal from './RulesModal';
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3000';

const CARD_WEIGHTS = { '6': 1, '7': 2, '8': 3, '9': 4, 'J': 5, 'Q': 6, 'K': 7, '10': 8, 'A': 9 };
const SUIT_NAMES = { hearts: 'ЧЕРВИ', diamonds: 'БУБНЫ', clubs: 'ТРЕФЫ', spades: 'ПИКИ' };
const SUIT_NAMES_LOWER = { hearts: 'черви', diamonds: 'бубны', clubs: 'трефы', spades: 'пики' };

export default function GameBoard({
  vkUserData, tableId, config, isBotMode, onExit,
  currentBalance, onGameEnd, onNewGame
}) {
  const myId = String(vkUserData?.id || '12345');

  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1280);
  const [myHand, setMyHand] = useState([]);
  const [selectedIndexes, setSelectedIndexes] = useState([]);
  const [tableCards, setTableCards] = useState([]);
  const [currentTopCards, setCurrentTopCards] = useState([]);
  const [trickActive, setTrickActive] = useState(false);
  const [requiredCount, setRequiredCount] = useState(0);
  const [circle, setCircle] = useState(1);
  const [roundNumber, setRoundNumber] = useState(0);
  const [trumpCard, setTrumpCard] = useState(null);
  const [trumpSuit, setTrumpSuit] = useState('');
  const [players, setPlayers] = useState([]);
  const [currentTurnId, setCurrentTurnId] = useState(null);
  const [attackerId, setAttackerId] = useState(null);
  const [topPlayerId, setTopPlayerId] = useState(null);
  const [discardedIds, setDiscardedIds] = useState([]);
  const [gameLog, setGameLog] = useState('Подключение к серверу...');
  const [showBito, setShowBito] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [winnerId, setWinnerId] = useState(null);
  const [goatLimit, setGoatLimit] = useState(12);
  const [deckCount, setDeckCount] = useState(0);
  const [teamGoatPoints, setTeamGoatPoints] = useState({ A: 0, B: 0 });
  const [teamRoundPoints, setTeamRoundPoints] = useState({ A: 0, B: 0 });
  const [menuOpen, setMenuOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  const socketRef = useRef(null);
  const startedRef = useRef(false);
  const bitoTimerRef = useRef(null);
  const gameEndedRef = useRef(false);
  const onGameEndRef = useRef(onGameEnd);
  onGameEndRef.current = onGameEnd;

  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const socket = io(SOCKET_URL);
    socketRef.current = socket;

    socket.emit('requestStartGame', {
      tableId: tableId || `table_${Date.now()}`,
      config: config || {},
      userId: myId,
      userName: vkUserData?.first_name || 'Игрок'
    });

    socket.on('gameStateUpdate', (data) => {
      setTableCards(data.tableCards || []);
      setCurrentTopCards(data.currentTopCards || []);
      setTrickActive(!!data.trickActive);
      setRequiredCount(data.requiredCount || 0);
      setCircle(data.circle || 1);
      setRoundNumber(data.roundNumber || 0);
      setCurrentTurnId(data.currentTurnId);
      setAttackerId(data.attackerId || null);
      setTopPlayerId(data.topPlayerId || null);
      setDiscardedIds(data.discardedIds || []);
      setPlayers(data.playersInfo || []);
      setTrumpCard(data.trumpCard || null);
      if (data.trumpSuit !== undefined) setTrumpSuit(data.trumpSuit || '');
      setGameLog(data.log || '');
      setGameOver(!!data.gameOver);
      setWinnerId(data.winnerId || null);
      if (data.goatLimit) setGoatLimit(data.goatLimit);
      if (typeof data.deckCount === 'number') setDeckCount(data.deckCount);
      if (data.teamGoatPoints) setTeamGoatPoints(data.teamGoatPoints);
      if (data.teamRoundPoints) setTeamRoundPoints(data.teamRoundPoints);

      if (data.gameOver && !gameEndedRef.current) {
        gameEndedRef.current = true;
        const stake = config?.stake || 0;
        const isTeam = config?.mode === 'team';
        const won = isTeam
          ? data.winnerId === 'TEAM_A'
          : String(data.winnerId) === myId;
        const payout = won ? (isTeam ? stake * 2 : stake * 4) : 0;
        const net = won ? payout - stake : -stake;
        const winnerLabel = isTeam
          ? (data.winnerId === 'TEAM_A' ? 'Команда A (Вы + Робот 2)' : 'Команда B (Робот 1 + Робот 3)')
          : (String(data.winnerId) === myId
              ? 'Вы'
              : (data.playersInfo?.find(p => String(p.id) === String(data.winnerId))?.name || '—'));
        if (onGameEndRef.current) {
          onGameEndRef.current({
            won, stake, payout, net,
            mode: isTeam ? 'team' : 'solo',
            winnerId: data.winnerId,
            winnerLabel,
            players: data.playersInfo
          });
        }
      }

      if (['trick_resolved', 'round_ended', 'game_over'].includes(data.event)) {
        setShowBito(true);
        if (bitoTimerRef.current) clearTimeout(bitoTimerRef.current);
        bitoTimerRef.current = setTimeout(() => setShowBito(false), 1000);
      }
    });

    socket.on('humanHandUpdate', (data) => {
      setMyHand(data.hand || []);
      setSelectedIndexes([]);
    });

    return () => {
      if (bitoTimerRef.current) clearTimeout(bitoTimerRef.current);
      socket.off();
      socket.disconnect();
    };
  }, []);

  const isSmallPhone = windowWidth < 480;
  const isTabletOrPhone = windowWidth < 900;
  const cardW = isSmallPhone ? 62 : isTabletOrPhone ? 78 : 104;
  const cardH = isSmallPhone ? 90 : isTabletOrPhone ? 113 : 150;

  const me = players.find(p => String(p.id) === myId);
  const isActive = me?.isActive !== false;
  const isMyTurn = String(currentTurnId) === myId && isActive && !gameOver;

  const isQueenMode = config?.mode === 'team' && config?.subMode === 'queen';
  const iAlreadyDiscarded = trickActive && discardedIds.includes(myId);

  const others = players.filter(p => String(p.id) !== myId && p.isActive);
  const maxAttack = others.length
    ? Math.min(...others.map(p => p.cardsCount || 0))
    : myHand.length;

  const getSuitSymbol = (s) => ({ hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' }[s] || '');
  const isRed = (s) => ['hearts', 'diamonds'].includes(s);

  const canBeatClient = (attackCard, defendCard) => {
    if (!attackCard || !defendCard) return false;

    if (isQueenMode) {
      if (attackCard.isQueenOfSpades) return !!defendCard.isSevenOfClubs;
      if (defendCard.isQueenOfSpades) return !attackCard.isSevenOfClubs;
    }

    if (attackCard.suit === defendCard.suit) {
      return CARD_WEIGHTS[defendCard.rank] > CARD_WEIGHTS[attackCard.rank];
    }
    if (defendCard.suit === trumpSuit && attackCard.suit !== trumpSuit) return true;
    return false;
  };

  const canBeatAll = (hand, targets) => {
    const N = targets.length;
    if (!N || hand.length < N) return false;

    const used = new Array(hand.length).fill(false);
    const assignment = new Array(N);

    const order = targets
      .map((t, idx) => ({ t, idx }))
      .sort((a, b) =>
        hand.filter(c => canBeatClient(a.t, c)).length -
        hand.filter(c => canBeatClient(b.t, c)).length
      );

    function backtrack(pos) {
      if (pos === N) return true;
      const { t, idx } = order[pos];

      const candidates = [];
      for (let i = 0; i < hand.length; i++) {
        if (used[i]) continue;
        const c = hand[i];
        if (!canBeatClient(t, c)) continue;
        if (isQueenMode && c.isQueenOfSpades && hand.some(hc => !hc.isQueenOfSpades)) continue;
        candidates.push(i);
      }

      candidates.sort((a, b) => {
        const ca = hand[a], cb = hand[b];
        const aTrump = ca.suit === trumpSuit ? 1 : 0;
        const bTrump = cb.suit === trumpSuit ? 1 : 0;
        if (aTrump !== bTrump) return aTrump - bTrump;
        return (CARD_WEIGHTS[ca.rank] - CARD_WEIGHTS[cb.rank]);
      });

      for (const i of candidates) {
        used[i] = true;
        assignment[idx] = i;
        if (backtrack(pos + 1)) return true;
        used[i] = false;
        assignment[idx] = undefined;
      }
      return false;
    }

    return backtrack(0);
  };

  const canIBeatTop = trickActive && !iAlreadyDiscarded
    ? canBeatAll(myHand, currentTopCards)
    : false;

    // Ищем, можно ли выбранными картами побить все карты на столе (в любом порядке)
  const findBeatingAssignment = (cards, targets) => {
    const N = targets.length;
    if (!N || cards.length !== N) return null;
    const used = new Array(cards.length).fill(false);
    const assignment = new Array(N);

    const order = targets
      .map((t, idx) => ({ t, idx }))
      .sort((a, b) =>
        cards.filter(c => canBeatClient(a.t, c)).length -
        cards.filter(c => canBeatClient(b.t, c)).length
      );

    function backtrack(pos) {
      if (pos === N) return true;
      const { t, idx } = order[pos];
      const candidates = [];
      for (let i = 0; i < cards.length; i++) {
        if (used[i]) continue;
        const c = cards[i];
        if (!canBeatClient(t, c)) continue;
        candidates.push(i);
      }
      candidates.sort((a, b) => {
        const ca = cards[a], cb = cards[b];
        const aT = ca.suit === trumpSuit ? 1 : 0;
        const bT = cb.suit === trumpSuit ? 1 : 0;
        if (aT !== bT) return aT - bT;
        return CARD_WEIGHTS[ca.rank] - CARD_WEIGHTS[cb.rank];
      });
      for (const i of candidates) {
        used[i] = true;
        assignment[idx] = i;
        if (backtrack(pos + 1)) return true;
        used[i] = false;
        assignment[idx] = undefined;
      }
      return false;
    }

    return backtrack(0) ? assignment : null;
  };

  const selectedAssignment = (() => {
    if (!trickActive || selectedIndexes.length !== requiredCount) return null;
    const selectedCards = selectedIndexes.map(i => myHand[i]);
    if (selectedCards.some(c => !c)) return null;
    return findBeatingAssignment(selectedCards, currentTopCards);
  })();

  const selectedBeatAll = !!selectedAssignment;

  const toggleSelectCard = (index) => {
    if (!isMyTurn) return;

    const card = myHand[index];
    if (!card) return;

    if (selectedIndexes.includes(index)) {
      setSelectedIndexes(prev => prev.filter(i => i !== index));
      return;
    }

    if (isQueenMode && card.isQueenOfSpades && myHand.some(c => !c.isQueenOfSpades)) {
      setGameLog('Даму пик нельзя играть, пока есть другая карта!');
      return;
    }

    if (trickActive && requiredCount > 0) {
      if (selectedIndexes.length >= requiredCount) {
        setGameLog(`Нужно выбрать ровно ${requiredCount} карт(ы). Сними выделение, чтобы заменить.`);
        return;
      }
      setSelectedIndexes(prev => [...prev, index]);
      return;
    }

    if (selectedIndexes.length === 0) {
      setSelectedIndexes([index]);
      return;
    }

    const firstCard = myHand[selectedIndexes[0]];
    if (firstCard && firstCard.suit === card.suit) {
      if (selectedIndexes.length >= maxAttack) {
        setGameLog(`Нельзя пойти больше ${maxAttack} карт(ами): у соперника меньше карт.`);
        return;
      }
      setSelectedIndexes(prev => [...prev, index]);
    } else {
      setSelectedIndexes([index]);
    }
  };

  const handleSendTurn = () => {
    if (!isMyTurn || iAlreadyDiscarded) return;
    const socket = socketRef.current;
    if (!socket) return;
    if (selectedIndexes.length === 0) return;
    if (trickActive && requiredCount > 0 && selectedIndexes.length !== requiredCount) return;
    if (trickActive && !selectedBeatAll) return;

    // Если это ответ — отправляем карты в том порядке, который бьёт слоты на столе
    let orderedIndexes = selectedIndexes;
    if (trickActive && selectedAssignment) {
      orderedIndexes = selectedAssignment.map(cardIdxInSelected => selectedIndexes[cardIdxInSelected]);
    }

    socket.emit('humanMakeTurn', {
      tableId: tableId || 'default_table',
      cardIndexes: orderedIndexes,
      isDiscard: false
    });
    setSelectedIndexes([]);
  };

  const handleDiscard = () => {
    if (!isMyTurn) return;
    const socket = socketRef.current;
    if (!socket) return;

    socket.emit('humanMakeTurn', {
      tableId: tableId || 'default_table',
      cardIndexes: selectedIndexes,
      isDiscard: true
    });
    setSelectedIndexes([]);
  };

  const handleNewGame = () => {
    setMenuOpen(false);
    if (onNewGame) {
      onNewGame();
      return;
    }
    const socket = socketRef.current;
    if (!socket) return;
    socket.emit('requestStartGame', {
      tableId: tableId || `table_${Date.now()}`,
      config: config || {},
      userId: myId,
      userName: vkUserData?.first_name || 'Игрок'
    });
  };

  const handleExit = () => {
    setMenuOpen(false);
    if (onExit) onExit();
  };

  const getFanStyles = (index, total, isSelected) => {
    const mid = (total - 1) / 2;
    const spacing = cardW * (total <= 4 ? 0.62 : total === 5 ? 0.55 : 0.48);
    const tx = (index - mid) * spacing;
    const ty = Math.abs(index - mid) * (isSmallPhone ? 3 : 4) + (isSelected ? -cardH * 0.14 : 0);
    const rot = (index - mid) * 2.8;
    return {
      position: 'absolute',
      transform: `translate(${tx}px, ${ty}px) rotate(${rot}deg) scale(${isSelected ? 1.03 : 1})`,
      zIndex: isSelected ? 100 + index : index,
      transition: 'all 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275)'
    };
  };

  const renderBotHandBacks = (count) => {
    const backs = [];
    const mid = (count - 1) / 2;
    const bw = Math.round(cardW * 0.42);
    const bh = Math.round(cardH * 0.42);
    for (let i = 0; i < count; i++) {
      const tx = (i - mid) * 11;
      backs.push(
        <div key={i} style={{
          position: 'absolute', width: `${bw}px`, height: `${bh}px`,
          background: 'radial-gradient(circle, #dc2626 20%, #7f1d1d 100%)',
          border: '1px solid #fff', borderRadius: '4px',
          transform: `translateX(${tx}px) rotate(${(i - mid) * 4}deg)`,
          boxShadow: '1px 2px 4px rgba(0,0,0,0.4)'
        }} />
      );
    }
    return (
      <div style={{
        position: 'relative', width: `${bw + 35}px`, height: `${bh}px`,
        display: 'flex', justifyContent: 'center', marginTop: '6px'
      }}>
        {backs}
      </div>
    );
  };

  const renderCardBack = (scaleOverride = 1) => {
    const w = cardW * scaleOverride;
    const h = cardH * scaleOverride;
    return (
      <div style={{
        width: `${w}px`, height: `${h}px`,
        background: 'radial-gradient(circle, #dc2626 20%, #7f1d1d 100%)',
        border: '2px solid #fff', borderRadius: '6px',
        boxShadow: '0 4px 10px rgba(0,0,0,0.4)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: `${Math.round(h * 0.25)}px`, color: '#fbbf24'
      }}>
        🎲
      </div>
    );
  };

  const renderPremiumCard = (card, styleProps = {}, onClickAction = null) => {
    if (!card) return null;
    const cardColor = isRed(card.suit) ? '#e11d48' : '#111827';
    const pad = isSmallPhone ? 4 : isTabletOrPhone ? 5 : 7;
    const rankSize = isSmallPhone ? 14 : isTabletOrPhone ? 16 : 21;
    const suitSize = isSmallPhone ? 10 : isTabletOrPhone ? 12 : 15;
    const centerSize = isSmallPhone ? 26 : isTabletOrPhone ? 34 : 46;

    return (
      <div style={{
        width: `${cardW}px`, height: `${cardH}px`, background: '#ffffff', borderRadius: '6px',
        boxShadow: '0 4px 10px rgba(0,0,0,0.3)', border: '1px solid #d1d5db',
        color: cardColor, display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        padding: `${pad}px`, boxSizing: 'border-box', position: 'relative', userSelect: 'none',
        ...styleProps
      }} onClick={onClickAction}>
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          position: 'absolute', top: `${pad}px`, left: `${pad + 1}px`, lineHeight: 1
        }}>
          <span style={{ fontWeight: '900', fontSize: `${rankSize}px`, fontFamily: 'monospace' }}>{card.rank}</span>
          <span style={{ fontSize: `${suitSize}px`, marginTop: '1px' }}>{getSuitSymbol(card.suit)}</span>
        </div>

        <div style={{
          position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
          fontSize: `${['J', 'Q', 'K'].includes(card.rank) ? centerSize * 0.85 : centerSize}px`,
          opacity: ['J', 'Q', 'K'].includes(card.rank) ? 0.25 : 1
        }}>
          {getSuitSymbol(card.suit)}
        </div>

        {['J', 'Q', 'K'].includes(card.rank) && (
          <div style={{
            position: 'absolute', top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            width: `${cardW * 0.48}px`, height: `${cardH * 0.58}px`,
            border: `1px dashed ${cardColor}`, borderRadius: '3px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: `${Math.round(cardH * 0.17)}px`, fontWeight: 'bold',
            background: 'rgba(255,255,255,0.85)'
          }}>
            {card.rank === 'J' ? '🤵' : card.rank === 'Q' ? '👸' : '👑'}
          </div>
        )}

        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          position: 'absolute', bottom: `${pad}px`, right: `${pad + 1}px`,
          lineHeight: 1, transform: 'rotate(180deg)'
        }}>
          <span style={{ fontWeight: '900', fontSize: `${rankSize}px`, fontFamily: 'monospace' }}>{card.rank}</span>
          <span style={{ fontSize: `${suitSize}px`, marginTop: '1px' }}>{getSuitSymbol(card.suit)}</span>
        </div>
      </div>
    );
  };

  const renderBotPanel = (bot, position) => {
    if (!bot) return null;
    const isTurn = String(currentTurnId) === String(bot.id);
    const eliminated = !bot.isActive;
    const colorMap = { left: '#3b82f6', top: '#10b981', right: '#8b5cf6' };
    const emojiMap = { left: '🤖', top: '👽', right: '🤖' };
    const isTeam = config?.mode === 'team';
    const botGoat = isTeam ? (teamGoatPoints?.[bot.team] || 0) : (bot.goatPoints || 0);

    return (
      <div style={{
        position: 'absolute',
        ...position,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        background: 'rgba(0,0,0,0.6)', padding: isSmallPhone ? '6px' : '12px',
        borderRadius: '12px', color: '#fff',
        width: position.width || (isSmallPhone ? '78px' : '105px'),
        border: isTurn && !eliminated ? '2px solid #fbbf24' : '1px solid #4b5563',
        boxShadow: isTurn && !eliminated ? '0 0 15px #fbbf24' : 'none',
        opacity: eliminated ? 0.4 : 1,
        filter: eliminated ? 'grayscale(1)' : 'none',
        zIndex: 50
      }}>
        <div style={{
          width: isSmallPhone ? '32px' : '45px',
          height: isSmallPhone ? '32px' : '45px',
          borderRadius: '50%',
          background: colorMap[position.side || 'left'],
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: isSmallPhone ? '16px' : '22px'
        }}>
          {emojiMap[position.side || 'left']}
        </div>

        <div style={{
          fontSize: isSmallPhone ? '11px' : '13px', fontWeight: 'bold', marginTop: '4px',
          textDecoration: eliminated ? 'line-through' : 'none',
          textAlign: 'center'
        }}>
          {bot.name}
        </div>

        {eliminated ? (
          <div style={{ fontSize: '10px', color: '#ef4444', fontWeight: 'bold' }}>ВЫБЫЛ</div>
        ) : (
          <>
            <div style={{ fontSize: isSmallPhone ? '10px' : '11px', color: '#cbd5e1', marginTop: '3px' }}>
              Раунд: <strong style={{ color: '#fff' }}>{bot.roundPoints || 0}</strong>
            </div>
            <div style={{ fontSize: isSmallPhone ? '10px' : '11px', color: '#fbbf24', fontWeight: 'bold' }}>
              🐐 {botGoat}/{goatLimit}
            </div>
            {renderBotHandBacks(bot.cardsCount)}
          </>
        )}
      </div>
    );
  };

  const botLeft = players.at(1);
  const botTop = players.at(2);
  const botRight = players.at(3);

  const faceUpCards = tableCards.filter(c => !c.discarded);
  const discardedCards = tableCards.filter(c => c.discarded);

  const faceGroupsMap = {};
  faceUpCards.forEach(item => {
    const key = item.actionIndex || 1;
    if (!faceGroupsMap[key]) faceGroupsMap[key] = [];
    faceGroupsMap[key].push(item);
  });
  const faceGroupKeys = Object.keys(faceGroupsMap).map(Number).sort((a, b) => a - b);

  const trumpSuitColor = isRed(trumpSuit) ? '#dc2626' : '#111827';
  const isTeamMode = config?.mode === 'team';

  return (
    <div className="gameContainer" style={{
      position: 'relative', width: '100%', height: '100vh',
      background: 'radial-gradient(circle, #15803d 0%, #14532d 100%)',
      overflow: 'hidden', fontFamily: 'sans-serif'
    }}>
      <style>{`
        @keyframes dealToCenter {
          0% { transform: scale(0.4) translateY(120px); opacity: 0; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
        .animatePlay { animation: dealToCenter 0.35s cubic-bezier(0.19, 1, 0.22, 1) forwards; }
        .confirmTurnBtn:hover {
          background: linear-gradient(135deg, #4ade80 0%, #22c55e 100%) !important;
          box-shadow: 0 0 25px rgba(34, 197, 94, 0.7) !important;
        }
      `}</style>

      <button onClick={() => setMenuOpen(true)} style={{
        position: 'absolute', top: '10px', left: '10px', zIndex: 200,
        background: 'rgba(0, 0, 0, 0.75)', color: 'white',
        border: '1px solid #4b5563', padding: '8px 12px',
        borderRadius: '8px', cursor: 'pointer', fontSize: '18px'
      }}>⚙️</button>

      <div style={{
        position: 'absolute', top: isSmallPhone ? 'calc(50% - 115px)' : 'calc(50% - 160px)', left: '50%', transform: 'translateX(-50%)',
        background: 'rgba(0, 0, 0, 0.85)', border: '1px solid #3b82f6',
        padding: isSmallPhone ? '8px 12px' : '12px 20px', borderRadius: '8px', zIndex: 100,
        color: '#fff', fontSize: isSmallPhone ? '12px' : '14px',
        maxWidth: isSmallPhone ? '46vw' : '420px',
        boxShadow: '0 4px 15px rgba(59, 130, 246, 0.3)'
      }}>
        📢 {gameLog}
      </div>

      <div style={{
        position: 'absolute', top: isSmallPhone ? '60px' : '20px', left: '50%', transform: 'translateX(-50%)',
        color: '#fff', fontSize: isSmallPhone ? '12px' : '14px', fontWeight: 'bold', zIndex: 80,
        background: 'rgba(0,0,0,0.6)', padding: '6px 14px', borderRadius: '8px',
        display: 'flex', gap: '8px', alignItems: 'center', whiteSpace: 'nowrap'
      }}>
        <span>Раунд {roundNumber}</span>
        <span>· Колода {deckCount}</span>
        <span style={{ color: isRed(trumpSuit) ? '#f87171' : '#e2e8f0' }}>
          · Козырь: {trumpSuit ? `${getSuitSymbol(trumpSuit)} ${SUIT_NAMES_LOWER[trumpSuit] || ''}` : '—'}
        </span>
		        {config?.botDifficulty && (
          <span>
            · 🎯 {config.botDifficulty === 'easy' ? 'Легко' : config.botDifficulty === 'hard' ? 'Сложно' : 'Средне'}
          </span>
        )}
        {trickActive ? <span>· Круг {circle}</span> : null}
      </div>

      {(deckCount > 0 || trumpSuit) && (
        <div style={{
          position: 'absolute',
          top: isSmallPhone ? '100px' : '70px',
          left: isSmallPhone ? '170px' : '290px',
          width: `${Math.max(cardW + 30, 105)}px`, height: `${Math.max(cardH + 10, 105)}px`,
          zIndex: 90,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          {deckCount > 0 ? (
            <>
              {trumpCard && (
                <div style={{
                  position: 'absolute', bottom: '4px', left: `${cardW * 0.25}px`,
                  transform: 'rotate(-90deg)',
                  boxShadow: '4px 2px 12px rgba(0,0,0,0.6)', borderRadius: '6px'
                }}>
                  {renderPremiumCard(trumpCard, { border: '2px solid #fff' })}
                </div>
              )}

              <div style={{
                position: 'absolute', top: '0', left: '0',
                width: `${cardW}px`, height: `${cardH}px`,
                background: 'radial-gradient(circle, #dc2626 20%, #7f1d1d 100%)',
                border: '2px solid #fbbf24', borderRadius: '6px',
                boxShadow: '5px 5px 15px rgba(0,0,0,0.7)',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                color: '#fbbf24'
              }}>
                <div style={{ fontSize: isSmallPhone ? '9px' : '11px', opacity: 0.85, textTransform: 'uppercase', letterSpacing: '1px' }}>
                  Колода
                </div>
                <div style={{ fontSize: isSmallPhone ? '20px' : '30px', fontWeight: '900', lineHeight: 1.1 }}>
                  {deckCount}
                </div>
              </div>
            </>
          ) : (
            <div style={{
              width: `${Math.max(cardW * 1.08, 88)}px`,
              height: `${Math.max(cardW * 1.08, 88)}px`,
              borderRadius: '50%',
              background: '#ffffff',
              border: `4px solid ${trumpSuitColor}`,
              boxShadow: '0 4px 18px rgba(0,0,0,0.55)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              color: trumpSuitColor
            }}>
              <div style={{ fontSize: `${Math.round(cardW * 0.42)}px`, lineHeight: 1, fontWeight: 'bold' }}>
                {getSuitSymbol(trumpSuit)}
              </div>
              <div style={{
                fontSize: isSmallPhone ? '8px' : '10px', marginTop: '2px',
                color: trumpSuitColor, textTransform: 'uppercase',
                letterSpacing: '0.5px', fontWeight: 'bold'
              }}>
                {SUIT_NAMES[trumpSuit] || 'КОЗЫРЬ'}
              </div>
            </div>
          )}
        </div>
      )}

      {renderBotPanel(botLeft, { left: isSmallPhone ? '10px' : '30px', top: '50%', transform: 'translateY(-50%)', side: 'left' })}
      {renderBotPanel(botTop, { top: isSmallPhone ? '100px' : '70px', left: '50%', transform: 'translateX(-50%)', width: isSmallPhone ? '95px' : '120px', side: 'top' })}
      {renderBotPanel(botRight, { right: isSmallPhone ? '10px' : '30px', top: '50%', transform: 'translateY(-50%)', side: 'right' })}

      <div style={{
        position: 'absolute', top: isSmallPhone ? '165px' : '215px', left: '50%', transform: 'translateX(-50%)',
        color: '#fbbf24', fontSize: isSmallPhone ? '13px' : '16px', fontWeight: 'bold', zIndex: 80,
        textShadow: '0 2px 4px rgba(0,0,0,0.6)', letterSpacing: '0.5px', textAlign: 'center',
        maxWidth: '90vw'
      }}>
        {gameOver
          ? '🏁 Игра окончена'
          : !isActive
            ? '❌ Вы выбыли (набрали лимит 🐐)'
            : isMyTurn
              ? (trickActive
                  ? (iAlreadyDiscarded
                      ? `🔴 Вы уже сбросили: сбросьте ровно ${requiredCount} карт(ы)`
                      : !canIBeatTop
                        ? `⚠️ Побить нечем — нажмите «НЕ МОГУ ПЕРЕБИТЬ»`
                        : (circle > 1
                            ? `🔴 Круг ${circle}: побейте ровно ${requiredCount} карт(ы) или нажмите «НЕ МОГУ ПЕРЕБИТЬ»`
                            : `🔴 Твой ответ: побейте ровно ${requiredCount} карт(ы) или сбросьте`))
                  : '🔴 ТВОЙ ХОД (атака)')
              : '⏳ Боты/соперники думают...'}
      </div>

      {!isActive && !gameOver && (
        <div style={{
          position: 'absolute', top: isSmallPhone ? '210px' : '260px', left: '50%',
          transform: 'translateX(-50%)', zIndex: 220,
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px'
        }}>
          <div style={{
            background: 'rgba(0,0,0,0.75)', padding: '8px 16px',
            borderRadius: '10px', color: '#fca5a5', fontSize: '13px', fontWeight: 600,
            border: '1px solid rgba(239,68,68,0.5)'
          }}>
            Вы выбыли. Матч продолжается...
          </div>
          <button onClick={handleExit} style={{
            background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)',
            color: 'white', border: '2px solid #fff',
            padding: '8px 20px', borderRadius: '20px',
            fontSize: '13px', fontWeight: 'bold', cursor: 'pointer'
          }}>
            🚪 В главное меню
          </button>
        </div>
      )}

      <div style={{
        position: 'absolute', top: '50%', left: '50%',
        transform: 'translate(-50%, -50%)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        minWidth: isSmallPhone ? '92vw' : isTabletOrPhone ? '75vw' : '720px',
        minHeight: isSmallPhone ? '170px' : isTabletOrPhone ? '200px' : '260px',
        border: '3px dashed rgba(255,255,255,0.2)', borderRadius: '20px',
        background: 'rgba(0,0,0,0.06)', padding: '12px', zIndex: 60
      }}>
        {showBito && (
          <div style={{
            background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)',
            color: 'white', fontSize: isSmallPhone ? '26px' : '38px', fontWeight: '900',
            padding: '14px 48px', borderRadius: '14px',
            border: '3px solid #fff', boxShadow: '0 0 35px rgba(220, 38, 38, 0.9)',
            letterSpacing: '4px'
          }}>
            БИТО
          </div>
        )}

        {!showBito && faceGroupKeys.length > 0 && (
          <div style={{
            display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center'
          }}>
            {faceGroupKeys.map((gKey, gIdx) => {
              const groupCards = faceGroupsMap[gKey];
              const firstItem = groupCards[0];
              const isTopGroup = trickActive && String(firstItem.playerId) === String(topPlayerId);

              return (
                <div key={gKey} style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center',
                  position: 'relative',
                  marginLeft: gIdx === 0 ? 0 : (isSmallPhone ? '-12px' : '-22px'),
                  zIndex: gIdx + 1,
                  padding: '4px 6px',
                  borderRadius: '10px',
                  border: isTopGroup ? '2px solid #fbbf24' : '1px solid transparent',
                  boxShadow: isTopGroup ? '0 0 15px rgba(251,191,36,0.5)' : 'none',
                  background: isTopGroup ? 'rgba(251,191,36,0.08)' : 'transparent'
                }}>
                  <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center' }}>
                    {groupCards.map((cItem, cIdx) => (
                      <div key={cIdx} style={{
                        marginLeft: cIdx === 0 ? 0 : `${-(cardW * 0.42)}px`,
                        zIndex: cIdx + 1,
                        position: 'relative'
                      }}>
                        {renderPremiumCard(cItem.card)}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!showBito && discardedCards.length > 0 && (
          <div style={{
            position: 'absolute', right: '10px', bottom: '8px',
            display: 'flex', flexDirection: 'column', alignItems: 'center',
            background: 'rgba(0,0,0,0.45)', padding: '4px 8px', borderRadius: '8px',
            border: '1px solid rgba(255,255,255,0.15)'
          }}>
            <div style={{ fontSize: isSmallPhone ? '8px' : '10px', color: '#cbd5e1', marginBottom: '2px', fontWeight: 'bold' }}>
              Сброс: {discardedCards.length}
            </div>
            <div style={{ position: 'relative', width: `${cardW * 0.5}px`, height: `${cardH * 0.5}px` }}>
              {discardedCards.slice(-3).map((_, idx) => (
                <div key={idx} style={{
                  position: 'absolute',
                  left: `${idx * 3}px`,
                  top: `${idx * 2}px`
                }}>
                  {renderCardBack(0.5)}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Таблица слева: только очки раунда и штрафные 🐐 (без количества карт) */}
      <div style={{
        position: 'absolute', top: isSmallPhone ? '42px' : '55px', left: isSmallPhone ? '10px' : '20px',
        background: 'rgba(0, 0, 0, 0.85)', borderRadius: '10px',
        padding: isSmallPhone ? '8px' : '14px', color: 'white',
        width: isSmallPhone ? '165px' : '245px',
        boxShadow: '0 4px 15px rgba(0,0,0,0.5)', zIndex: 100,
        border: '1px solid #4b5563'
      }}>
        <div style={{
          fontSize: isSmallPhone ? '10px' : '12px', fontWeight: 'bold', color: '#fbbf24',
          marginBottom: '6px', borderBottom: '1px solid #4b5563',
          paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px'
        }}>
          📊 Раунд · 🐐 до {goatLimit}:
        </div>

        {players.map((p, idx) => (
          <div key={idx} style={{
            fontSize: isSmallPhone ? '11px' : '13px', margin: '5px 0',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px',
            color: p.id === myId ? '#4ade80' : p.isActive ? '#fff' : '#6b7280',
            fontWeight: p.id === myId ? 'bold' : 'normal',
            textDecoration: p.isActive ? 'none' : 'line-through'
          }}>
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {p.id === myId ? '⭐ Вы' : p.name}
              {isTeamMode && p.team ? ` (${p.team})` : ''}
            </span>
            <span style={{ minWidth: '26px', textAlign: 'right', color: '#cbd5e1' }}>
              {p.roundPoints || 0}
            </span>
            {!isTeamMode && (
              <span style={{
                minWidth: '52px', textAlign: 'right',
                color: (p.goatPoints || 0) >= goatLimit ? '#ef4444' : '#fbbf24'
              }}>
                🐐{p.goatPoints || 0}/{goatLimit}
              </span>
            )}
          </div>
        ))}

        {isTeamMode && (
          <div style={{ marginTop: '8px', borderTop: '1px solid #4b5563', paddingTop: '6px' }}>
            <div style={{
              fontSize: isSmallPhone ? '10px' : '12px',
              color: '#4ade80', marginBottom: '4px',
              display: 'flex', justifyContent: 'space-between'
            }}>
              <span>Команда A (Вы + Р2)</span>
              <strong>Раунд {teamRoundPoints?.A || 0} · 🐐{teamGoatPoints?.A || 0}/{goatLimit}</strong>
            </div>
            <div style={{
              fontSize: isSmallPhone ? '10px' : '12px',
              color: '#60a5fa',
              display: 'flex', justifyContent: 'space-between'
            }}>
              <span>Команда B (Р1 + Р3)</span>
              <strong>Раунд {teamRoundPoints?.B || 0} · 🐐{teamGoatPoints?.B || 0}/{goatLimit}</strong>
            </div>
          </div>
        )}
      </div>

      <div style={{
        position: 'absolute', bottom: '10px', left: '50%', transform: 'translateX(-50%)',
        display: 'flex', justifyContent: 'center', width: '100%',
        height: `${cardH + 30}px`, zIndex: 100
      }}>
        <div style={{
          position: 'relative', width: `${Math.max(windowWidth * 0.85, cardW * 4.5)}px`, height: `${cardH + 20}px`,
          display: 'flex', justifyContent: 'center'
        }}>
          {myHand.map((card, i) => {
            const isSelected = selectedIndexes.includes(i);
            return (
              <div key={i} style={getFanStyles(i, myHand.length, isSelected)}>
                {renderPremiumCard(card, {
                  boxShadow: isSelected ? '0 0 25px #fbbf24' : '0 4px 12px rgba(0,0,0,0.4)',
                  border: isSelected ? '3px solid #fbbf24' : '1px solid #d1d5db',
                  cursor: isMyTurn ? 'pointer' : 'default'
                }, () => toggleSelectCard(i))}
              </div>
            );
          })}
        </div>
      </div>

      {isMyTurn && !gameOver && (
        <div style={{
          position: 'absolute', bottom: `${cardH + 65}px`, left: '50%',
          transform: 'translateX(-50%)', display: 'flex', gap: '10px', zIndex: 250
        }}>
          {!trickActive && selectedIndexes.length > 0 && (
            <button className="confirmTurnBtn" onClick={handleSendTurn} style={{
              background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
              color: 'white', border: '2px solid #fff',
              padding: isSmallPhone ? '8px 20px' : '12px 38px', borderRadius: '24px',
              fontSize: isSmallPhone ? '13px' : '15px', fontWeight: 'bold', cursor: 'pointer',
              boxShadow: '0 6px 20px rgba(0,0,0,0.4)',
              letterSpacing: '1px', textTransform: 'uppercase'
            }}>
              ПОХОДИТЬ ({selectedIndexes.length})
            </button>
          )}

          {trickActive && !iAlreadyDiscarded && (
            <>
              {canIBeatTop && (
                <button
                  className="confirmTurnBtn"
                  onClick={handleSendTurn}
                  disabled={!selectedBeatAll}
                  style={{
                    background: selectedBeatAll
                      ? 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)'
                      : '#374151',
                    color: 'white', border: '2px solid #fff',
                    padding: isSmallPhone ? '8px 16px' : '12px 24px', borderRadius: '24px',
                    fontSize: isSmallPhone ? '13px' : '15px', fontWeight: 'bold',
                    cursor: selectedBeatAll ? 'pointer' : 'not-allowed',
                    opacity: selectedBeatAll ? 1 : 0.55
                  }}
                >
                  ПОБИТЬ ({selectedIndexes.length}/{requiredCount})
                </button>
              )}

              <button
                onClick={handleDiscard}
                style={{
                  background: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)',
                  color: 'white', border: '2px solid #fff',
                  padding: isSmallPhone ? '8px 16px' : '12px 24px', borderRadius: '24px',
                  fontSize: isSmallPhone ? '13px' : '15px', fontWeight: 'bold', cursor: 'pointer',
                  boxShadow: '0 6px 20px rgba(0,0,0,0.4)'
                }}
              >
                {circle > 1 ? 'НЕ МОГУ ПЕРЕБИТЬ' : 'СБРОС (не бить)'}
              </button>
            </>
          )}

          {trickActive && iAlreadyDiscarded && (
            <button
              onClick={handleDiscard}
              style={{
                background: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)',
                color: 'white', border: '2px solid #fff',
                padding: isSmallPhone ? '8px 20px' : '12px 30px', borderRadius: '24px',
                fontSize: isSmallPhone ? '13px' : '15px', fontWeight: 'bold', cursor: 'pointer',
                boxShadow: '0 6px 20px rgba(0,0,0,0.4)'
              }}
            >
              СБРОСИТЬ ({selectedIndexes.length}/{requiredCount})
            </button>
          )}
        </div>
      )}

      {menuOpen && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 500,
          background: 'rgba(0,0,0,0.75)',
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{
            background: '#1f2937', borderRadius: '16px', padding: '30px',
            display: 'flex', flexDirection: 'column', gap: '12px',
            border: '1px solid #4b5563', minWidth: '280px'
          }}>
            <div style={{
              color: 'white', fontSize: '20px', fontWeight: 'bold',
              textAlign: 'center', marginBottom: '8px'
            }}>
              Меню
            </div>

            <button onClick={() => setMenuOpen(false)} style={{
              background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
              color: 'white', border: 'none', padding: '14px 20px',
              borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer'
            }}>
              ▶️ Продолжить
            </button>
			            <button onClick={() => { setMenuOpen(false); setRulesOpen(true); }} style={{
              background: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)',
              color: 'white', border: 'none', padding: '14px 20px',
              borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer'
            }}>
              📖 Правила
            </button>

            <button onClick={handleNewGame} style={{
              background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
              color: 'white', border: 'none', padding: '14px 20px',
              borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer'
            }}>
              🔄 Новая игра
            </button>

            <button onClick={handleExit} style={{
              background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)',
              color: 'white', border: 'none', padding: '14px 20px',
              borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer'
            }}>
              🚪 В главное меню
            </button>
          </div>
        </div>
      )}

      {gameOver && (() => {
        const stake = config?.stake || 0;
        const isTeam = config?.mode === 'team';
        const won = isTeam
          ? winnerId === 'TEAM_A'
          : String(winnerId) === myId;
        const payout = won ? (isTeam ? stake * 2 : stake * 4) : 0;
        const net = won ? payout - stake : -stake;
        const winnerLabel = isTeam
          ? (winnerId === 'TEAM_A' ? 'Команда A (Вы + Робот 2)' : 'Команда B (Робот 1 + Робот 3)')
          : (String(winnerId) === myId
              ? 'Вы'
              : (players.find(p => String(p.id) === String(winnerId))?.name || '—'));

        return (
          <div style={{
            position: 'absolute', inset: 0, zIndex: 600,
            background: 'rgba(0,0,0,0.85)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '16px'
          }}>
            <div style={{
              background: 'linear-gradient(180deg, #1f2937 0%, #111827 100%)',
              borderRadius: '18px', padding: '28px',
              display: 'flex', flexDirection: 'column', gap: '14px',
              alignItems: 'stretch', border: '2px solid #fbbf24',
              boxShadow: '0 0 50px rgba(251, 191, 36, 0.35)',
              width: '100%', maxWidth: '420px', color: '#fff'
            }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: '52px', lineHeight: 1 }}>🏆</div>
                <div style={{
                  color: '#fbbf24', fontSize: '20px', fontWeight: 'bold',
                  textAlign: 'center', marginTop: '6px'
                }}>
                  Победитель матча
                </div>
                <div style={{ fontSize: '16px', fontWeight: 600, marginTop: '2px' }}>
                  {winnerLabel}
                </div>
              </div>

              <div style={{
                background: won
                  ? 'linear-gradient(135deg, rgba(34,197,94,0.18) 0%, rgba(22,163,74,0.08) 100%)'
                  : 'linear-gradient(135deg, rgba(239,68,68,0.18) 0%, rgba(185,28,28,0.08) 100%)',
                border: `1px solid ${won ? 'rgba(34,197,94,0.5)' : 'rgba(239,68,68,0.5)'}`,
                borderRadius: '12px', padding: '12px 14px',
                display: 'flex', flexDirection: 'column', gap: '6px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#cbd5e1' }}>
                  <span>Ставка</span>
                  <strong style={{ color: '#fbbf24' }}>{stake} 🪙</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#cbd5e1' }}>
                  <span>{won ? 'Выигрыш' : 'Проигрыш'}</span>
                  <strong style={{ color: net >= 0 ? '#4ade80' : '#f87171' }}>
                    {net > 0 ? `+${net}` : net} 🪙
                  </strong>
                </div>
                {typeof currentBalance === 'number' && (
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', fontSize: '13px',
                    color: '#cbd5e1', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '6px'
                  }}>
                    <span>Баланс</span>
                    <strong style={{ color: '#fff' }}>{currentBalance.toLocaleString()} 🪙</strong>
                  </div>
                )}
              </div>

              <div style={{
                background: 'rgba(255,255,255,0.04)', borderRadius: '12px',
                padding: '10px 12px', border: '1px solid rgba(255,255,255,0.08)'
              }}>
                <div style={{
                  fontSize: '11px', color: '#94a3b8', textTransform: 'uppercase',
                  letterSpacing: '1px', marginBottom: '6px'
                }}>
                  Итоги игроков
                </div>
                {players.map((p) => {
                  const pGoat = isTeam ? (teamGoatPoints?.[p.team] || 0) : (p.goatPoints || 0);
                  return (
                    <div key={p.id} style={{
                      display: 'flex', justifyContent: 'space-between',
                      fontSize: '12px', padding: '3px 0',
                      color: String(p.id) === myId ? '#4ade80' : (p.isActive ? '#fff' : '#6b7280'),
                      fontWeight: String(p.id) === myId ? 'bold' : 'normal'
                    }}>
                      <span>{String(p.id) === myId ? '⭐ Вы' : p.name}</span>
                      <span>
                        Раунд {p.roundPoints || 0} · 🐐 {pGoat}/{goatLimit}
                        {!p.isActive && ' · выбыл'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <button onClick={handleNewGame} style={{
                background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
                color: 'white', border: 'none', padding: '14px 30px',
                borderRadius: '12px', fontSize: '16px', fontWeight: 'bold',
                cursor: 'pointer', width: '100%'
              }}>
                🔄 Новая игра ({stake} 🪙)
              </button>

              <button onClick={handleExit} style={{
                background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)',
                color: 'white', border: 'none', padding: '14px 30px',
                borderRadius: '12px', fontSize: '16px', fontWeight: 'bold',
                cursor: 'pointer', width: '100%'
              }}>
                🚪 В главное меню
              </button>
            </div>
          </div>
        );
      })()}
	        {rulesOpen && <RulesModal onClose={() => setRulesOpen(false)} />}
    </div>
  );
}