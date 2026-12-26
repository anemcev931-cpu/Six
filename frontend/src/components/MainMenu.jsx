import React, { useState } from 'react';
import './menuStyles.css';
import RulesModal from './RulesModal';

const STAKE_OPTIONS = [100, 500, 1000, 5000, 10000];

export default function MainMenu({ userProfile, onStartGame, onWatchAdReward, lastReport }) {
  const [mode, setMode] = useState('solo');
  const [subMode, setSubMode] = useState('normal');
  const [isBotMode, setIsBotMode] = useState(true);
  const [stakeIndex, setStakeIndex] = useState(0);
  const [goatLimit, setGoatLimit] = useState(12);
  const [botDifficulty, setBotDifficulty] = useState('medium');
  const [targetPoints] = useState(12);
  const [maxPlayers] = useState(4);
  const [showRules, setShowRules] = useState(false);

  const currentStake = STAKE_OPTIONS[stakeIndex];

  const handleStart = () => {
    if (userProfile.chips < currentStake) {
      alert('У вас недостаточно фишек!');
      return;
    }
    onStartGame(
      {
        mode, subMode, targetPoints, maxPlayers,
        stake: currentStake, goatLimit,
        botDifficulty: isBotMode ? botDifficulty : 'medium'
      },
      isBotMode
    );
  };

  const handleBonus = () => alert('🎁 Ежедневный бонус собран!');

  return (
    <div className="menuWrap">
      <div className="menuGlow" />
      <div className="menuCard">
        <div className="menuHeader">
          <div className="brand">
            <span className="brandIcon">♠</span>
            <div>
              <div className="brandTitle">Шестикарточный Козёл</div>
              <div className="brandSub">Онлайн-стол</div>
            </div>
          </div>
          <div className="chipsBadge">
            <span className="chipIcon">🪙</span>
            <span>{userProfile.chips.toLocaleString()}</span>
          </div>
        </div>

        <div className="profileRow">
          <div className="avatarRing">
            <img
              src={userProfile.avatarUrl || 'https://vk.com/images/camera_200.png'}
              alt="Avatar"
              className="avatarImg"
            />
          </div>
          <div className="profileInfo">
            <div className="profileName">{userProfile.firstName}</div>
            <div className="profileStreak">🔥 Серия: {userProfile.loginStreak} дн.</div>
          </div>
        </div>

        {lastReport && (
          <div className={`reportBanner ${lastReport.won ? 'win' : 'lose'}`}>
            <span className="reportIcon">{lastReport.won ? '🏆' : '💔'}</span>
            <span>
              Прошлая игра: {lastReport.won ? 'Победа' : 'Поражение'} · ставка {lastReport.stake} ·{' '}
              <strong>{lastReport.net > 0 ? `+${lastReport.net}` : lastReport.net} 🪙</strong>
            </span>
          </div>
        )}

        <div className="bonusRow">
          <button className="bonusBtn" onClick={handleBonus}>
            <span>🎁</span> Бонус
          </button>
          <button className="bonusBtn" onClick={() => setShowRules(true)}>
            <span>📖</span> Правила
          </button>
          <button className="bonusBtn ad" onClick={onWatchAdReward}>
            <span>📺</span> +2500
          </button>
        </div>

        <div className="settingsBox">
          <div className="settingsTitle">Настройки стола</div>

          <div className="settingRow">
            <span className="label">Противники</span>
            <div className="segmented">
              <button
                className={`segBtn ${isBotMode ? 'active' : ''}`}
                onClick={() => setIsBotMode(true)}
              >🤖 Боты</button>
              <button
                className={`segBtn ${!isBotMode ? 'active' : ''}`}
                onClick={() => {
                  alert('🌐 Онлайн-режим пока в разработке. Играйте с ботами!');
                  setIsBotMode(true);
                }}
              >👥 Онлайн</button>
            </div>
          </div>

          {isBotMode && (
            <div className="settingRow">
              <span className="label">Сложность ботов</span>
              <div className="segmented">
                <button
                  className={`segBtn ${botDifficulty === 'easy' ? 'active' : ''}`}
                  onClick={() => setBotDifficulty('easy')}
                >😴 Легкий</button>
                <button
                  className={`segBtn ${botDifficulty === 'medium' ? 'active' : ''}`}
                  onClick={() => setBotDifficulty('medium')}
                >🙂 Средний</button>
                <button
                  className={`segBtn ${botDifficulty === 'hard' ? 'active' : ''}`}
                  onClick={() => setBotDifficulty('hard')}
                >😎 Высокий</button>
              </div>
            </div>
          )}

          <div className="settingRow">
            <span className="label">Режим</span>
            <div className="segmented">
              <button
                className={`segBtn ${mode === 'solo' ? 'active' : ''}`}
                onClick={() => { setMode('solo'); setSubMode('normal'); }}
              >Сам за себя</button>
              <button
                className={`segBtn ${mode === 'team' ? 'active' : ''}`}
                onClick={() => setMode('team')}
              >Команда 2×2</button>
            </div>
          </div>

          {mode === 'team' && (
            <div className="settingRow">
              <span className="label">Правила</span>
              <div className="segmented">
                <button
                  className={`segBtn ${subMode === 'normal' ? 'active' : ''}`}
                  onClick={() => setSubMode('normal')}
                >Обычный</button>
                <button
                  className={`segBtn ${subMode === 'queen' ? 'active' : ''}`}
                  onClick={() => setSubMode('queen')}
                >💥 На Даму</button>
              </div>
            </div>
          )}

          <div className="settingRow">
            <span className="label">Играть до</span>
            <div className="segmented">
              <button
                className={`segBtn ${goatLimit === 12 ? 'active' : ''}`}
                onClick={() => setGoatLimit(12)}
              >12 🐐</button>
              <button
                className={`segBtn ${goatLimit === 24 ? 'active' : ''}`}
                onClick={() => setGoatLimit(24)}
              >24 🐐</button>
            </div>
          </div>

          <div className="settingRow stakeRow">
            <div className="stakeHeader">
              <span className="label">Ставка стола</span>
              <span className="stakeValue">💰 {currentStake.toLocaleString()}</span>
            </div>
            <input
              type="range"
              min="0"
              max={STAKE_OPTIONS.length - 1}
              value={stakeIndex}
              onChange={(e) => setStakeIndex(Number(e.target.value))}
              className="stakeSlider"
            />
            <div className="stakeMarks">
              {STAKE_OPTIONS.map((opt, i) => (
                <span key={opt} className={i === stakeIndex ? 'markActive' : ''}>
                  {opt >= 1000 ? `${opt / 1000}k` : opt}
                </span>
              ))}
            </div>
          </div>
        </div>

        <button className="startBtn" onClick={handleStart}>
          <span className="startBtnTitle">{isBotMode ? 'НАЧАТЬ МАТЧ' : 'НАЙТИ СТОЛ'}</span>
          <span className="startBtnSub">
            {mode === 'team' ? 'Команда 2×2' : 'Сам за себя'} · до {goatLimit}🐐 · ставка {currentStake}
            {isBotMode ? ` · боты: ${botDifficulty === 'easy' ? 'лёгкие' : botDifficulty === 'hard' ? 'высокие' : 'средние'}` : ''}
          </span>
        </button>
      </div>

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
    </div>
  );
}