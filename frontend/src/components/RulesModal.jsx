import React from 'react';
import './rulesStyles.css';

export default function RulesModal({ onClose }) {
  return (
    <div
      className="rulesOverlay"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="rulesCard">
        <div className="rulesHeader">
          <div className="rulesTitle">
            <span>📖</span> Правила игры
          </div>
          <button className="rulesClose" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>

        <div className="rulesBody">
          <div className="rulesSection">
            <div className="rulesSectionTitle">🎯 Цель игры</div>
            <ul className="rulesList">
              <li><strong>4 игрока</strong> (вы и 3 соперника). Раздаётся по 6 карт, остальная колода — резерв.</li>
              <li>В каждом раунде игроки набирают очки за взятки. В колоде <em>120 очков</em>.</li>
              <li>Побеждает тот, у кого в раунде <em>больше всех очков</em>. Остальные получают штрафные очки <em>🐐</em>.</li>
              <li>Кто первый набрал лимит 🐐 (12 или 24 — зависит от настройки) — <strong>выбывает</strong>.</li>
              <li>Последний оставшийся становится <strong>победителем матча</strong>.</li>
            </ul>
          </div>

          <div className="rulesSection">
            <div className="rulesSectionTitle">🃏 Старшинство карт</div>
            <div className="rulesCardsOrder">
              <span className="rulesRankChip">6</span>
              <span className="rulesArrow">→</span>
              <span className="rulesRankChip">7</span>
              <span className="rulesArrow">→</span>
              <span className="rulesRankChip">8</span>
              <span className="rulesArrow">→</span>
              <span className="rulesRankChip">9</span>
              <span className="rulesArrow">→</span>
              <span className="rulesRankChip">В</span>
              <span className="rulesArrow">→</span>
              <span className="rulesRankChip">Д</span>
              <span className="rulesArrow">→</span>
              <span className="rulesRankChip">К</span>
              <span className="rulesArrow">→</span>
              <span className="rulesRankChip">10</span>
              <span className="rulesArrow">→</span>
              <span className="rulesRankChip">Т</span>
            </div>
            <div className="rulesNote">
              <strong>10 бьёт В, Д и К</strong>, но младше Туза. Козырь бьёт любую некозырную карту.
            </div>
          </div>

          <div className="rulesSection">
            <div className="rulesSectionTitle">💥 Очки за карты</div>
            <div className="rulesPointsTable">
              <div className="rulesPointsCell"><strong>0</strong>6, 7, 8, 9</div>
              <div className="rulesPointsCell"><strong>2</strong>Валет</div>
              <div className="rulesPointsCell"><strong>3</strong>Дама</div>
              <div className="rulesPointsCell"><strong>4</strong>Король</div>
              <div className="rulesPointsCell"><strong>10</strong>Десятка</div>
              <div className="rulesPointsCell"><strong>11</strong>Туз</div>
            </div>
            <div className="rulesNote">
              Всего в колоде 120 очков. Очки забирает победитель взятки.
            </div>
          </div>

          <div className="rulesSection">
            <div className="rulesSectionTitle">🔄 Ход и навал</div>
            <ul className="rulesList">
              <li>Ход идёт строго <strong>по часовой стрелке</strong>: Вы → Робот 1 → Робот 2 → Робот 3 → снова Вы.</li>
              <li>Первый ход делает игрок с <em>самым младшим козырем</em>.</li>
              <li>Атакующий может пойти <strong>1–4 картами одной масти</strong> (ограничено количеством карт у соперников).</li>
              <li>Каждый следующий игрок обязан положить <strong>столько же карт</strong>: либо <em>побить все</em>, либо <em>сбросить все</em> (рубашкой вниз).</li>
              <li>Если хоть одна карта не побита — считается сброс всех карт этого игрока.</li>
              <li><strong>Пасовать нельзя</strong> — нужно обязательно сходить картами.</li>
            </ul>
          </div>

          <div className="rulesSection">
            <div className="rulesSectionTitle">♻️ Круги перебивания</div>
            <ul className="rulesList">
              <li>После 1-го круга, если атакующего побили — он получает шанс <strong>перебить все</strong> карты.</li>
              <li>Если перебил — начинается следующий круг, ход снова идёт по часовой стрелке.</li>
              <li>Круг 2+ идут, пока кто-то не сбросит или не сможет перебить.</li>
              <li>Тот, кто <strong>сбросил</strong> в каком-либо круге, больше не может бить в этом розыгрыше — только сбрасывать.</li>
              <li>Если атакующий на круге 2+ не может перебить — он <em>не сбрасывает карты</em>, взятка сразу закрывается.</li>
            </ul>
          </div>

          <div className="rulesSection">
            <div className="rulesSectionTitle">🐐 Штрафы по итогам раунда</div>
            <ul className="rulesList">
              <li><strong>Победитель раунда</strong> (больше всех очков) — штраф <em>0</em>.</li>
              <li>У кого <em>0 очков</em> за раунд — штраф <strong>+6 🐐</strong>.</li>
              <li>У кого от <em>1 до 30 очков</em> — штраф <strong>+4 🐐</strong>.</li>
              <li>У кого <em>31 и больше</em> — штраф <strong>+2 🐐</strong>.</li>
              <li>После начисления: кто достиг лимита 🐐 — выбывает из матча.</li>
            </ul>
          </div>

          <div className="rulesSection">
            <div className="rulesSectionTitle">💥 Режим «На Даму» (только 2×2)</div>
            <ul className="rulesList">
              <li><strong>Дама пик (Q♠)</strong> бьёт любую карту, даже козырного туза.</li>
              <li>Её может поймать только <strong>семёрка крестей (7♣)</strong>.</li>
              <li>Если Даму поймали 7♣: автору Дамы штраф <em>+4 🐐</em>, если у него уже была взятка, иначе <em>+6 🐐</em>.</li>
              <li>Даму пик <strong>нельзя сбрасывать/играть ею</strong>, пока в руке есть другая карта — только если нет другого варианта.</li>
            </ul>
          </div>

          <div className="rulesSection">
            <div className="rulesSectionTitle">👥 Режим «Команда 2×2»</div>
            <ul className="rulesList">
              <li>Команда A: <strong>Вы + Робот 2</strong>. Команда B: <strong>Робот 1 + Робот 3</strong>.</li>
              <li>Очки раунда и штрафы 🐐 — <em>общие на команду</em>.</li>
              <li>В раунде побеждает команда с большим суммарным числом очков.</li>
              <li>Проигравшая команда получает штрафы по общим очкам (0 → +6, 1–30 → +4, 31+ → +2).</li>
              <li>Когда команда набирает лимит 🐐 — вся команда проигрывает матч.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}