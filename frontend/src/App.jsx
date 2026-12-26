import React, { useState, useEffect } from 'react';
import vkBridge from '@vkontakte/vk-bridge';
import MainMenu from './components/MainMenu';
import GameBoard from './components/GameBoard';

export default function App() {
  const [vkUser, setVkUser] = useState(null);
  const [gameState, setGameState] = useState('loading');
  const [activeTableConfig, setActiveTableConfig] = useState(null);
  const [isBotGame, setIsBotGame] = useState(false);
  const [chipsBalance, setChipsBalance] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lastReport, setLastReport] = useState(null);
  const [gameKey, setGameKey] = useState(0);

  useEffect(() => {
    const init = async () => {
      let user = null;
      const isVK = window.location.search.includes('vk_app_id') ||
        (window.parent !== window && window.location.ancestorOrigins?.length > 0);
      if (isVK) {
        try {
          await Promise.race([
            vkBridge.send('VKWebAppInit'),
            new Promise((_, rej) => setTimeout(() => rej(new Error('vk_init_timeout')), 2000))
          ]);
          user = await Promise.race([
            vkBridge.send('VKWebAppGetUserInfo'),
            new Promise((_, rej) => setTimeout(() => rej(new Error('vk_user_timeout')), 2000))
          ]);
        } catch (e) {
          console.warn('VK init failed, using test user:', e);
        }
      }
      if (!user) user = { id: 12345, first_name: 'Тестовый Игрок', photo_200: '' };
      setVkUser(user);
      setChipsBalance(25000);
      setStreak(3);
      setGameState('menu');
    };
    init();
  }, []);

  const handleWatchAdReward = async () => {
    try {
      const adResult = await vkBridge.send('VKWebAppShowNativeAds', { type: 'rewarded' });
      if (adResult.result) {
        setChipsBalance(prev => prev + 2500);
        alert('💰 Видео просмотрено! Начислено 2 500 фишек.');
      }
    } catch (err) {
      if (import.meta.env.DEV) {
        setChipsBalance(prev => prev + 2500);
        alert('📺 Тестовый просмотр рекламы на ПК: Начислено 2 500 фишек!');
      } else {
        alert('Реклама недоступна.');
      }
    }
  };

  const handleStartGame = (config, isBotModeSelected) => {
    const stake = config?.stake || 0;
    if (chipsBalance < stake) {
      alert('Недостаточно фишек для этой ставки!');
      return;
    }
    setChipsBalance(prev => prev - stake);
    setActiveTableConfig(config);
    setIsBotGame(isBotModeSelected);
    setLastReport(null);
    setGameKey(k => k + 1);
    setGameState('playing');
  };

  const handleGameEnd = (report) => {
    if (report.won && report.payout) {
      setChipsBalance(prev => prev + report.payout);
    }
    setLastReport(report);
  };

  const handleNewGame = () => {
    const stake = activeTableConfig?.stake || 0;
    if (chipsBalance < stake) {
      alert('Недостаточно фишек для новой игры!');
      setGameState('menu');
      return;
    }
    setChipsBalance(prev => prev - stake);
    setLastReport(null);
    setGameKey(k => k + 1);
  };

  const handleExitToMenu = () => {
    setGameState('menu');
  };

  if (gameState === 'loading' || !vkUser) {
    return (
      <div style={{ color: 'white', textAlign: 'center', marginTop: '100px', fontFamily: 'sans-serif' }}>
        🔄 Загрузка...
      </div>
    );
  }

  return (
    <>
      {gameState === 'menu' && (
        <MainMenu
          userProfile={{
            firstName: vkUser.first_name,
            avatarUrl: vkUser.photo_200,
            chips: chipsBalance,
            loginStreak: streak
          }}
          onStartGame={handleStartGame}
          onWatchAdReward={handleWatchAdReward}
          lastReport={lastReport}
        />
      )}
      {gameState === 'playing' && (
        <GameBoard
          key={gameKey}
          vkUserData={vkUser}
          tableId={`table_${activeTableConfig?.stake || 100}_${vkUser.id}_${gameKey}`}
          config={activeTableConfig}
          isBotMode={isBotGame}
          currentBalance={chipsBalance}
          onGameEnd={handleGameEnd}
          onNewGame={handleNewGame}
          onExit={handleExitToMenu}
        />
      )}
    </>
  );
}