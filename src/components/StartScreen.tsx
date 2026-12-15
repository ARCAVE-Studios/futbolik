import { useMemo, useState } from 'react';
import type { Category, Difficulty, GameSettings, Question } from '../types';
import { CATEGORIES, DIFFICULTIES, CATEGORY_LABEL, DIFFICULTY_LABEL } from '../types';
import { eligibleQuestions } from '../lib/game';
import { Scene, SceneButton, SceneLink, SceneSeg, SceneSteps } from './Scene';
import { SceneArt } from './ModeArt';

const ROUND_OPTIONS = [5, 10, 15];

/** "Yakın Olan Kazanır" sahnesi: aynı cihazda iki kişi; isimler, raund sayısı, isteğe bağlı kategori/zorluk. */
export function StartScreen({ bank, initial, onStart, onOnline }: {
  bank: Question[]; initial: GameSettings;
  onStart: (s: GameSettings) => void;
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
    <Scene tone="coral" visual={<SceneArt id="yakin" />} title="Yakın Olan Kazanır" tagline="İki tahmin, tek gerçek rakam." testid="scene-yakin"
      cta={<>
        <SceneButton onClick={() => { if (canStart) onStart({ names: [name1, name2], rounds, categories: cats, difficulties: diffs }); }} disabled={!canStart} testid="yakin-start">Oyunu başlat</SceneButton>
        {onOnline && <SceneButton secondary onClick={onOnline} testid="quiz-online">Online oyna</SceneButton>}
      </>}>
      <form className="scene-card scene-players" onSubmit={start}>
        <label className="p1">1. oyuncu<input id="p1" value={n1} maxLength={18} onChange={(e) => setN1(e.target.value)} placeholder="Oyuncu 1" /></label>
        <span className="vs" aria-hidden="true">VS</span>
        <label className="p2">2. oyuncu<input id="p2" value={n2} maxLength={18} onChange={(e) => setN2(e.target.value)} placeholder="Oyuncu 2" /></label>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
      {sameNames && <p className="err">İki oyuncuya farklı isim ver.</p>}

      <SceneSeg label="Raund sayısı" options={ROUND_OPTIONS.map((r) => ({ v: r, l: `${r} raund` }))} value={rounds} onChange={setRounds} />

      <SceneLink onClick={() => setShowFilters((v) => !v)}>{showFilters ? 'Kategori ve zorluk seçimini gizle' : 'Kategori ve zorluk seç'}</SceneLink>
      {showFilters && (
        <div className="scene-card filters">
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
      <p className={`scene-note${enough && cats.length && diffs.length ? '' : ' err'}`}>
        {cats.length === 0 || diffs.length === 0
          ? 'En az bir kategori ve bir zorluk seç.'
          : enough
            ? `${available} soru arasından ${rounds} tanesi rastgele, tekrarsız gelecek.`
            : `Seçimine uyan yalnızca ${available} soru var. Daha az raund seç ya da filtreyi genişlet.`}
      </p>

      <SceneSteps steps={[
        <>Soru gelir. Önce <b>{name1}</b> tahminini gizlice girer.</>,
        <>Cihaz <b>{name2}</b> adlı oyuncuya geçer, o da tahminini girer.</>,
        <>Tam isabet <b>2 puan</b>, kimse tam bilemezse en yakın tahmin <b>1 puan</b>. Uzaklıklar eşitse puan yok.</>,
      ]} />
    </Scene>
  );
}
