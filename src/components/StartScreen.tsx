import { useMemo, useState } from 'react';
import type { Category, Difficulty, GameSettings, GameRecord, Question } from '../types';
import { CATEGORIES, DIFFICULTIES, CATEGORY_LABEL, DIFFICULTY_LABEL } from '../types';
import { eligibleQuestions } from '../lib/game';
import { PitchArt } from './common';
import { MODE_TITLE, type DuelMode } from '../lib/duel/engine';
import { supabaseEnabled } from '../lib/supabase';

const ROUND_OPTIONS = [5, 10, 15];

export function StartScreen({ bank, initial, history, onStart, onClearHistory, onDaily, dailyDone, onHL, onGF, onKP, onCW, onDuel, onOnline }: {
  bank: Question[]; initial: GameSettings; history: GameRecord[];
  onStart: (s: GameSettings) => void; onClearHistory: () => void; onDaily: () => void; dailyDone: boolean; onHL: () => void; onGF: () => void; onKP: () => void; onCW: () => void; onDuel: (m: DuelMode) => void;
  /** Oda kodlu online "Yakın Olan Kazanır" (yalnızca Supabase'li web derlemesinde) */
  onOnline?: () => void;
}) {
  const [n1, setN1] = useState(initial.names[0]);
  const [n2, setN2] = useState(initial.names[1]);
  const [rounds, setRounds] = useState(initial.rounds);
  const [cats, setCats] = useState<Category[]>(initial.categories);
  const [diffs, setDiffs] = useState<Difficulty[]>(initial.difficulties);
  const [showFilters, setShowFilters] = useState(cats.length < CATEGORIES.length || diffs.length < 3);

  const available = useMemo(() => eligibleQuestions(bank, { categories: cats, difficulties: diffs }).length, [bank, cats, diffs]);
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const name1 = n1.trim() || 'Oyuncu 1';
  const name2 = n2.trim() || 'Oyuncu 2';
  const sameNames = name1.toLocaleLowerCase('tr') === name2.toLocaleLowerCase('tr');
  const enough = available >= rounds;
  const canStart = enough && cats.length > 0 && diffs.length > 0 && !sameNames;

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    if (canStart) onStart({ names: [name1, name2], rounds, categories: cats, difficulties: diffs });
  };

  return (
    <div className="start">
      <section className="hero">
        <div className="hero-text">
          <h1>Yakın Olan Kazanır</h1>
          <p className="lede">Futbolun gerçek rakamları üzerine iki kişilik tahmin düellosu. Transfer bedelleri, gol rekorları, şampiyonluklar: doğru cevaba en çok yaklaşan raundu alır.</p>
          <ul className="facts">
            <li><b>{bank.length}</b> kaynaklı soru</li>
            <li><b>5</b> kategori</li>
            <li><b>3</b> zorluk</li>
          </ul>
        </div>
        <div className="hero-art"><PitchArt /></div>
      </section>

      <section className="panel duel-promo" aria-label="2 kişilik düello modları">
        <div className="duel-promo-head">
          <p className="kicker">Yeni · 2 kişilik düello · İlk 3 puan kazanır</p>
          <h2>Ortak futbolcuyu ilk sen bul</h2>
          <p className="muted">Sırayla seçim yapın, 30 saniyede doğru futbolcuyu ilk yazan puanı alsın. {supabaseEnabled ? 'Aynı cihazda oynayın, online rakip bulun ya da oda koduyla arkadaşınla oynayın.' : 'İki oyuncu aynı cihazda oynar.'}</p>
        </div>
        <div className="duel-promo-modes">
          <button type="button" className="duel-mode-card" onClick={() => onDuel('teams')} data-testid="promo-duel-teams">
            <span className="duel-mode-icon" aria-hidden="true"><i>T</i><b>×</b><i>T</i></span>
            <b>{MODE_TITLE.teams}</b>
            <span>İki takımda da forma giymiş bir futbolcu bul.</span>
          </button>
          <button type="button" className="duel-mode-card" onClick={() => onDuel('teamNat')} data-testid="promo-duel-teamNat">
            <span className="duel-mode-icon" aria-hidden="true"><i>T</i><b>×</b><i>M</i></span>
            <b>{MODE_TITLE.teamNat}</b>
            <span>Bu takımda oynamış, bu ülkeden bir futbolcu bul.</span>
          </button>
        </div>
      </section>

      <section className="panel gf-promo cw-promo">
        <div className="cw-promo-art" aria-hidden="true"><span className="c">▸</span><span>G</span><span>O</span><span>L</span><span className="x" /><span>O</span><span className="x" /><span className="x" /><span className="c">▸</span><span>L</span><span>İ</span><span>G</span></div>
        <div>
          <p className="kicker">Yeni mod · Tek kişilik · Seviye seviye</p>
          <h2>Futbol Çengel Bulmaca</h2>
          <p className="muted">Gazetedeki çengel bulmaca, futbol diliyle: takımlar, futbolcular, hocalar, statlar ve terimler birbirine kenetlenir. Bulmacayı bitir, yıldız topla, seviye atla.</p>
        </div>
        <button type="button" className="btn primary" onClick={onCW} data-testid="promo-cw">Bulmaca çöz</button>
      </section>

      <section className="panel gf-promo kp-promo">
        <ol className="kp-promo-path" aria-hidden="true"><li>?</li><li>?</li><li>?</li><li>★</li></ol>
        <div>
          <p className="kicker">Yeni mod · Kulüp kulüp ipucu · Her gün yeni futbolcu</p>
          <h2>Kariyer Yolu</h2>
          <p className="muted">Futbolcunun kulüpleri tek tek açılır, en az bilinenden en ünlüsüne. Kaç kulüpte bilirsin? Sonucunu 🟥🟥🟩⬜ kartıyla paylaş.</p>
        </div>
        <button type="button" className="btn primary" onClick={onKP} data-testid="promo-kp">Kariyer Yolu oyna</button>
      </section>

      <section className="panel gf-promo">
        <ol className="gf-promo-cards" aria-hidden="true"><li>1</li><li>2</li><li>3</li><li>?</li></ol>
        <div>
          <p className="kicker">Yeni mod · 4 ipucu · 10 futbolcu</p>
          <h2>Gizemli Futbolcu</h2>
          <p className="muted">Kimliği gizli futbolcuyu aşamalı ipuçlarından bul. 1. ipucunda bilirsen 4 puan, son ipucunda 1 puan. Her ipucunda tek tahmin hakkı.</p>
        </div>
        <button type="button" className="btn primary" onClick={onGF} data-testid="promo-gf">Gizemli Futbolcu oyna</button>
      </section>

      <section className="panel hl-promo">
        <div className="hl-promo-vs" aria-hidden="true"><span>?</span><b>VS</b><span>?</span></div>
        <div>
          <p className="kicker">Sonsuz seri · Liderlik tablosu</p>
          <h2>Hangisi Daha Fazla?</h2>
          <p className="muted">İki futbolcu ya da iki kulüp, aynı istatistik. Hangisinin rakamı daha yüksek? Soru sınırı yok: yanlış yapana kadar seriyi büyüt, rekorunu kır, tabloda zirveye çık.</p>
        </div>
        <button type="button" className="btn primary" onClick={onHL}>Hangisi Daha Fazla? oyna</button>
      </section>

      <section className="panel daily-promo">
        <div>
          <p className="kicker">Günlük mod</p>
          <h2>Günün Futbol Meydan Okuması</h2>
          <p className="muted">Herkese aynı 5 soru, her gün 00.00'da (Türkiye saati) yenilenir. Serini koru, sonucunu cevapları göstermeden paylaş.</p>
        </div>
        <button type="button" className="btn primary" onClick={onDaily}>{dailyDone ? 'Bugünün sonucunu gör' : 'Bugünün meydan okumasını oyna'}</button>
      </section>

      {onOnline && (
        <section className="duel-online-cta quiz-online-cta" aria-label="Yakın Olan Kazanır online">
            <div>
              <b>Yakın Olan Kazanır · Online oyna</b>
              <span>Rastgele bir rakiple eşleş ya da oda kurup 5 haneli kodu arkadaşına gönder. İkiniz aynı soruları kendi telefonunuzda aynı anda cevaplarsınız; cevap ve iki tahmin birlikte açıklanır. İkiniz de giriş yapmış olmalısınız.</span>
            </div>
            <button type="button" className="btn primary" onClick={onOnline} data-testid="quiz-online">Online oyna</button>
        </section>
      )}
      {onOnline && <h2 className="duel-sub">Aynı cihazda iki kişi</h2>}

      <form className="panel setup" onSubmit={start}>
        <div className="players">
          <div className="field">
            <label htmlFor="p1">1. oyuncu</label>
            <input id="p1" className="p1" value={n1} maxLength={18} onChange={(e) => setN1(e.target.value)} placeholder="Oyuncu 1" />
          </div>
          <span className="vs" aria-hidden="true">VS</span>
          <div className="field">
            <label htmlFor="p2">2. oyuncu</label>
            <input id="p2" className="p2" value={n2} maxLength={18} onChange={(e) => setN2(e.target.value)} placeholder="Oyuncu 2" />
          </div>
        </div>
        {sameNames && <p className="err">İki oyuncuya farklı isim ver.</p>}

        <fieldset className="field">
          <legend>Raund sayısı</legend>
          <div className="seg" role="radiogroup">
            {ROUND_OPTIONS.map((r) => (
              <button type="button" key={r} role="radio" aria-checked={rounds === r} className={rounds === r ? 'on' : ''} onClick={() => setRounds(r)}>{r} raund</button>
            ))}
          </div>
        </fieldset>

        <button type="button" className="link-btn" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
          {showFilters ? 'Kategori ve zorluk seçimini gizle' : 'Kategori ve zorluk seç (isteğe bağlı)'}
        </button>

        {showFilters && (
          <div className="filters">
            <fieldset className="field">
              <legend>Kategoriler</legend>
              <div className="chips">
                {CATEGORIES.map((c) => (
                  <button type="button" key={c} aria-pressed={cats.includes(c)} className={`chip cat-${c}${cats.includes(c) ? ' on' : ''}`} onClick={() => setCats(toggle(cats, c))}>{CATEGORY_LABEL[c]}</button>
                ))}
              </div>
            </fieldset>
            <fieldset className="field">
              <legend>Zorluk</legend>
              <div className="chips">
                {DIFFICULTIES.map((d) => (
                  <button type="button" key={d} aria-pressed={diffs.includes(d)} className={`chip${diffs.includes(d) ? ' on' : ''}`} onClick={() => setDiffs(toggle(diffs, d))}>{DIFFICULTY_LABEL[d]}</button>
                ))}
              </div>
            </fieldset>
          </div>
        )}

        <div className="start-foot">
          <p className={enough ? 'muted' : 'err'}>
            {cats.length === 0 || diffs.length === 0
              ? 'En az bir kategori ve bir zorluk seç.'
              : enough
                ? `Seçimine uyan ${available} soru var; ${rounds} tanesi rastgele, tekrarsız gelecek.`
                : `Seçimine uyan yalnızca ${available} soru var. Daha az raund seç ya da filtreyi genişlet.`}
          </p>
          <button className="btn primary big" type="submit" disabled={!canStart}>Oyunu başlat</button>
        </div>
      </form>

      <section className="panel how">
        <h2>Nasıl oynanır?</h2>
        <ol>
          <li>Soru ekrana gelir. Önce <b>{name1}</b> tahminini girer ve kilitler.</li>
          <li>Tahmin gizlenir ve cihaz <b>{name2}</b> adlı oyuncuya geçer. O da tahminini girer.</li>
          <li>Doğru cevap ve kaynağı açıklanır. <b>Tam isabet 2 puan</b>; ikiniz de tam bilirseniz ikinize de 2 puan. Kimse tam bilemezse doğruya <b>en yakın tahmin 1 puan</b> alır. Uzaklıklar eşitse kimse puan almaz.</li>
        </ol>
      </section>

      {history.length > 0 && (
        <section className="panel">
          <div className="row between"><h2>Son oyunlar</h2><button className="btn ghost sm" onClick={onClearHistory}>Geçmişi temizle</button></div>
          <ul className="history">
            {history.slice(0, 6).map((h) => (
              <li key={h.id}>
                <span className="h-date">{new Date(h.date).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}</span>
                <span className={h.winner === 0 ? 'h-win' : ''}>{h.names[0]}</span>
                <span className="h-score">{h.scores[0]} - {h.scores[1]}</span>
                <span className={h.winner === 1 ? 'h-win' : ''}>{h.names[1]}</span>
                <span className="muted h-rounds">{h.mode === 'daily' ? 'Günlük' : `${h.rounds} raund`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
