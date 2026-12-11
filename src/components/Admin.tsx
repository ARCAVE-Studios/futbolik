import { useMemo, useState } from 'react';
import type { Question, Category, Difficulty } from '../types';
import { CATEGORIES, DIFFICULTIES, CATEGORY_LABEL, DIFFICULTY_LABEL } from '../types';
import { normalize, importAuto, toCsv, isHttpUrl } from '../data/importers';
import { formatNumber } from '../lib/number';
import { ConfirmDialog } from './common';
import { PlayerDbPane } from './PlayerDb';

const EMPTY: Question = { id: '', text: '', answer: 0, unit: 'gol', category: 'player', difficulty: 'medium', sourceName: '', sourceUrl: '', validAsOf: '', explanation: '' };

const SAMPLE_JSON = `[
  {
    "text": "Soru metni?",
    "answer": 42,
    "unit": "gol",
    "category": "player",
    "difficulty": "medium",
    "sourceName": "Kaynak adı",
    "sourceUrl": "https://...",
    "validAsOf": "2024-25 sezonu sonu",
    "measure": "Yalnızca lig golleri; kupa maçları hariç",
    "explanation": "Kısa hesaplama açıklaması"
  }
]`;
const SAMPLE_CSV = `text,answer,unit,category,difficulty,sourceName,sourceUrl,validAsOf,measure,explanation
"Soru metni?",42,gol,player,medium,Kaynak adı,https://...,2024-25 sezonu sonu,"Yalnızca lig golleri","Kısa açıklama"`;

export function Admin({ bank, onChange, onReset }: { bank: Question[]; onChange: (qs: Question[], removed?: string[]) => void; onReset: () => void }) {
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState<Category | 'all'>('all');
  const [diff, setDiff] = useState<Difficulty | 'all'>('all');
  const [editing, setEditing] = useState<Question | null>(null);
  const [toDelete, setToDelete] = useState<Question | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [tab, setTab] = useState<'list' | 'import' | 'export' | 'players'>('list');
  const [notice, setNotice] = useState('');

  const list = useMemo(() => {
    const s = search.trim().toLocaleLowerCase('tr');
    return bank.filter((q) => (cat === 'all' || q.category === cat) && (diff === 'all' || q.difficulty === diff)
      && (!s || q.text.toLocaleLowerCase('tr').includes(s) || q.sourceName.toLocaleLowerCase('tr').includes(s)));
  }, [bank, search, cat, diff]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    bank.forEach((q) => { c[q.category] = (c[q.category] || 0) + 1; });
    return c;
  }, [bank]);

  const save = (q: Question) => {
    const exists = bank.some((x) => x.id === q.id);
    onChange(exists ? bank.map((x) => (x.id === q.id ? q : x)) : [q, ...bank]);
    setEditing(null);
    flash(exists ? 'Soru güncellendi.' : 'Soru eklendi.');
  };
  const flash = (m: string) => { setNotice(m); setTimeout(() => setNotice(''), 3000); };

  return (
    <div className="admin">
      <div className="row between wrap">
        <div>
          <h1>Soru bankası</h1>
          <p className="muted">{bank.length} soru · {CATEGORIES.map((c) => `${CATEGORY_LABEL[c]}: ${counts[c] || 0}`).join(' · ')}</p>
        </div>
        <button className="btn primary" onClick={() => setEditing({ ...EMPTY })}>Yeni soru ekle</button>
      </div>

      <p className="disclaimer">
        Veriler canlı bir servise bağlı değildir. Sorular, bağlantısı verilen kaynaklardan elle derlenmiştir ve her biri belirtilen tarih veya sezon itibarıyla geçerlidir.
        Transfermarkt'ın herkese açık resmî bir API'si olmadığı için veri çekilmez; yeni sorular buradan ya da JSON/CSV ile eklenir. Değişiklikler yalnızca bu tarayıcıda saklanır.
      </p>

      <div className="tabs" role="tablist">
        {(['list', 'import', 'export', 'players'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {t === 'list' ? 'Sorular' : t === 'import' ? 'İçe aktar' : t === 'export' ? 'Dışa aktar' : 'Futbolcu veri tabanı'}
          </button>
        ))}
      </div>
      {notice && <p className="notice" role="status">{notice}</p>}

      {tab === 'list' && (
        <>
          <div className="toolbar">
            <input type="search" placeholder="Soru veya kaynak ara" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Ara" />
            <select value={cat} onChange={(e) => setCat(e.target.value as Category | 'all')} aria-label="Kategori">
              <option value="all">Tüm kategoriler</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
            </select>
            <select value={diff} onChange={(e) => setDiff(e.target.value as Difficulty | 'all')} aria-label="Zorluk">
              <option value="all">Tüm zorluklar</option>
              {DIFFICULTIES.map((d) => <option key={d} value={d}>{DIFFICULTY_LABEL[d]}</option>)}
            </select>
          </div>
          {list.length === 0 ? <p className="empty">Bu filtreye uyan soru yok.</p> : (
            <ul className="qlist">
              {list.map((q) => (
                <li key={q.id}>
                  <div className="ql-main">
                    <div className="badges">
                      <span className={`badge cat-${q.category}`}>{CATEGORY_LABEL[q.category]}</span>
                      <span className={`badge diff diff-${q.difficulty}`}>{DIFFICULTY_LABEL[q.difficulty]}</span>
                    </div>
                    <p className="ql-text">{q.text}</p>
                    <p className="ql-meta"><b className="nowrap">{formatNumber(q.answer, 4)} {q.unit}</b> · <a href={q.sourceUrl} target="_blank" rel="noopener noreferrer">{q.sourceName}</a> · {q.validAsOf}</p>
                    {q.measure && <p className="ql-meta">Ölçüm: {q.measure}</p>}
                  </div>
                  <div className="ql-actions">
                    <button className="btn ghost sm" onClick={() => setEditing({ ...q })}>Düzenle</button>
                    <button className="btn ghost sm danger-text" onClick={() => setToDelete(q)}>Sil</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="row end"><button className="btn ghost sm" onClick={() => setResetOpen(true)}>Varsayılan bankaya dön</button></div>
        </>
      )}

      {tab === 'import' && <ImportPane bank={bank} onImport={(qs, mode) => {
        const ids = new Set(qs.map((q) => q.id));
        const next = mode === 'replace' ? qs : [...qs, ...bank.filter((q) => !ids.has(q.id))];
        onChange(next, mode === 'replace' ? bank.filter((q) => !ids.has(q.id)).map((q) => q.id) : []);
        flash(`${qs.length} soru içe aktarıldı.`);
        setTab('list');
      }} />}

      {tab === 'export' && <ExportPane bank={bank} />}
      {tab === 'players' && <PlayerDbPane />}

      {editing && <EditModal q={editing} onCancel={() => setEditing(null)} onSave={save} />}
      <ConfirmDialog open={!!toDelete} title="Soru silinsin mi?" body={toDelete?.text} confirmLabel="Sil" danger
        onCancel={() => setToDelete(null)}
        onConfirm={() => { if (toDelete) { onChange(bank.filter((x) => x.id !== toDelete.id), [toDelete.id]); flash('Soru silindi.'); } setToDelete(null); }} />
      <ConfirmDialog open={resetOpen} title="Varsayılan bankaya dönülsün mü?" body="Eklediğin, düzenlediğin ve sildiğin tüm değişiklikler geri alınır." confirmLabel="Sıfırla" danger
        onCancel={() => setResetOpen(false)} onConfirm={() => { onReset(); setResetOpen(false); flash('Varsayılan soru bankası yüklendi.'); }} />
    </div>
  );
}

function EditModal({ q, onCancel, onSave }: { q: Question; onCancel: () => void; onSave: (q: Question) => void }) {
  const [f, setF] = useState<Record<string, string>>({ ...q, answer: q.id ? String(q.answer).replace('.', ',') : '' } as unknown as Record<string, string>);
  const [error, setError] = useState('');
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = normalize(f, 'Form');
    if (res.error || !res.q) { setError(res.error?.replace('Form: ', '') || 'Hata'); return; }
    onSave({ ...res.q, id: q.id || res.q.id });
  };
  return (
    <div className="modal-back" onClick={onCancel}>
      <form className="modal" role="dialog" aria-modal="true" aria-label={q.id ? 'Soruyu düzenle' : 'Yeni soru'} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h3>{q.id ? 'Soruyu düzenle' : 'Yeni soru'}</h3>
        <div className="field"><label htmlFor="f-text">Soru metni</label><textarea id="f-text" rows={3} value={f.text} onChange={set('text')} required /></div>
        <div className="grid2">
          <div className="field"><label htmlFor="f-ans">Doğru cevap</label><input id="f-ans" inputMode="decimal" value={f.answer} onChange={set('answer')} placeholder="ör. 127,2" required /></div>
          <div className="field"><label htmlFor="f-unit">Birim</label><input id="f-unit" value={f.unit} onChange={set('unit')} placeholder="milyon €, gol, maç…" required /></div>
          <div className="field"><label htmlFor="f-cat">Kategori</label>
            <select id="f-cat" value={f.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></div>
          <div className="field"><label htmlFor="f-diff">Zorluk</label>
            <select id="f-diff" value={f.difficulty} onChange={set('difficulty')}>{DIFFICULTIES.map((d) => <option key={d} value={d}>{DIFFICULTY_LABEL[d]}</option>)}</select></div>
          <div className="field"><label htmlFor="f-src">Kaynak adı</label><input id="f-src" value={f.sourceName} onChange={set('sourceName')} required /></div>
          <div className="field"><label htmlFor="f-url">Kaynak bağlantısı</label><input id="f-url" type="url" value={f.sourceUrl} onChange={set('sourceUrl')} placeholder="https://" required />
            {f.sourceUrl && !isHttpUrl(f.sourceUrl) && <small className="err">http(s) ile başlayan geçerli bir bağlantı gir.</small>}</div>
        </div>
        <div className="field"><label htmlFor="f-valid">Geçerli olduğu tarih / sezon</label><input id="f-valid" value={f.validAsOf} onChange={set('validAsOf')} placeholder="ör. 2024-25 sezonu sonu" required /></div>
        <div className="field"><label htmlFor="f-measure">Ölçüm tanımı</label><input id="f-measure" value={f.measure || ''} onChange={set('measure')} placeholder="ör. Yalnızca lig golleri; kupa maçları hariç" /></div>
        <div className="field"><label htmlFor="f-exp">Cevap nasıl hesaplandı?</label><textarea id="f-exp" rows={3} value={f.explanation} onChange={set('explanation')} placeholder="Neyin sayıldığı, bonusların dahil olup olmadığı vb." /></div>
        {error && <p className="err">{error}</p>}
        <div className="row end"><button type="button" className="btn ghost" onClick={onCancel}>Vazgeç</button><button className="btn primary" type="submit">Kaydet</button></div>
      </form>
    </div>
  );
}

function ImportPane({ bank, onImport }: { bank: Question[]; onImport: (qs: Question[], mode: 'merge' | 'replace') => void }) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const res = useMemo(() => (text.trim() ? importAuto(text, fileName) : null), [text, fileName]);
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setText(await file.text());
  };
  const dup = res ? res.questions.filter((q) => bank.some((b) => b.id === q.id)).length : 0;
  return (
    <div className="panel import">
      <p>Bir <b>.json</b> veya <b>.csv</b> dosyası seç ya da içeriği aşağıya yapıştır. Her soruda kaynak bağlantısı ve geçerlilik tarihi zorunludur. Kategori: transfer, player, club, league, tournament (veya Türkçe karşılıkları). İsteğe bağlı: measure (ölçüm tanımı). Zorluk: easy/medium/hard veya kolay/orta/zor.</p>
      <input type="file" accept=".json,.csv,application/json,text/csv" onChange={onFile} aria-label="Dosya seç" />
      <textarea rows={8} value={text} onChange={(e) => { setText(e.target.value); setFileName(''); }} placeholder={SAMPLE_JSON} aria-label="JSON veya CSV içeriği" spellCheck={false} />
      <details><summary>CSV örneği</summary><pre>{SAMPLE_CSV}</pre></details>
      {res && (
        <div className="import-res">
          <p><b>{res.questions.length}</b> geçerli soru bulundu{dup ? `, ${dup} tanesi mevcut soruların yerine geçecek` : ''}.</p>
          {res.errors.length > 0 && <ul className="errs">{res.errors.slice(0, 12).map((e, i) => <li key={i}>{e}</li>)}{res.errors.length > 12 && <li>… ve {res.errors.length - 12} hata daha</li>}</ul>}
        </div>
      )}
      <div className="row between wrap">
        <div className="seg sm" role="radiogroup">
          <button type="button" role="radio" aria-checked={mode === 'merge'} className={mode === 'merge' ? 'on' : ''} onClick={() => setMode('merge')}>Mevcut bankaya ekle</button>
          <button type="button" role="radio" aria-checked={mode === 'replace'} className={mode === 'replace' ? 'on' : ''} onClick={() => setMode('replace')}>Bankayı değiştir</button>
        </div>
        <button className="btn primary" disabled={!res || res.questions.length === 0} onClick={() => res && onImport(res.questions, mode)}>İçe aktar</button>
      </div>
    </div>
  );
}

function ExportPane({ bank }: { bank: Question[] }) {
  const [fmt, setFmt] = useState<'json' | 'csv'>('json');
  const [copied, setCopied] = useState('');
  const out = fmt === 'json' ? JSON.stringify(bank, null, 2) : toCsv(bank);
  const copy = async () => {
    try { await navigator.clipboard.writeText(out); setCopied('Kopyalandı.'); }
    catch { setCopied('Kopyalanamadı; metni seçip elle kopyala.'); }
    setTimeout(() => setCopied(''), 2500);
  };
  return (
    <div className="panel import">
      <p>Soru bankasını yedeklemek veya başka bir cihaza taşımak için kopyala; diğer cihazda "İçe aktar" sekmesine yapıştır.</p>
      <div className="row between wrap">
        <div className="seg sm" role="radiogroup">
          <button type="button" role="radio" aria-checked={fmt === 'json'} className={fmt === 'json' ? 'on' : ''} onClick={() => setFmt('json')}>JSON</button>
          <button type="button" role="radio" aria-checked={fmt === 'csv'} className={fmt === 'csv' ? 'on' : ''} onClick={() => setFmt('csv')}>CSV</button>
        </div>
        <button className="btn primary" onClick={copy}>Kopyala</button>
      </div>
      {copied && <p className="notice" role="status">{copied}</p>}
      <textarea rows={12} readOnly value={out} aria-label="Dışa aktarılan veri" onFocus={(e) => e.currentTarget.select()} />
    </div>
  );
}
