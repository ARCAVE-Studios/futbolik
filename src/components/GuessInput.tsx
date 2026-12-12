import { useEffect, useRef, useState } from 'react';
import { parseNumber, formatNumber } from '../lib/number';

export function GuessInput({ playerName, unit, onSubmit, note }: { playerName: string; unit: string; onSubmit: (v: number) => void; note?: string }) {
  const [raw, setRaw] = useState('');
  const [touched, setTouched] = useState(false);
  const [masked, setMasked] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const parsed = parseNumber(raw);
  const invalid = raw.trim() !== '' && parsed === null;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (parsed !== null) onSubmit(parsed);
  };
  return (
    <form className="guess" onSubmit={submit} autoComplete="off">
      <label htmlFor="guess-input" className="guess-label"><strong>{playerName}</strong>, tahminin nedir?</label>
      <div className={`guess-field${invalid ? ' bad' : ''}`}>
        <input
          id="guess-input" ref={ref} type="text" inputMode="decimal" value={raw} className={masked ? 'masked' : ''}
          onChange={(e) => setRaw(e.target.value)} placeholder="Tahminini yaz" aria-describedby="guess-help"
          spellCheck={false} autoCorrect="off" autoCapitalize="off"
        />
        <span className="guess-unit">{unit}</span>
        <button type="button" className="mask-btn" onClick={() => setMasked((m) => !m)} aria-pressed={masked}>{masked ? 'Göster' : 'Gizle'}</button>
      </div>
      <p id="guess-help" className="hint">
        {parsed !== null && masked
          ? <>Tahmin gizlendi.</>
          : parsed !== null
          ? <>Algılanan değer: <b className="nowrap">{formatNumber(parsed, 4)} {unit}</b></>
          : invalid || (touched && raw.trim() === '')
            ? <span className="err">Geçerli bir sayı gir. Örnek: 127,5 · 1.246 · 88</span>
            : <>Ondalık için virgül (7,69), binlik için nokta (1.246) kullanabilirsin.</>}
      </p>
      <p className="privacy-note">{note ?? 'Rakibin ekranı görmesin. Gönderdiğinde tahminin gizlenir ve cihaz rakibine geçer.'}</p>
      <button className="btn primary big" type="submit" disabled={parsed === null}>Tahmini kilitle</button>
    </form>
  );
}
