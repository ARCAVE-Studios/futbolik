/**
 * Yönetim ekranı: merkezî futbolcu veri tabanını arama ve kayıt ayrıntısı (kaynaklar, doğrulama tarihi).
 * Kayıtlar salt okunurdur; yeni veri tools/players/ betikleriyle eklenir (bkz. tools/players/README.md).
 */
import { useMemo, useState } from 'react';
import { getPool, careerLine, clubName, POOL_INFO } from '../data/players/pool';
import type { PoolPlayer, Stint } from '../data/players/schema';

const STATUS_TR = { active: 'Aktif', retired: 'Emekli', unknown: 'Bilinmiyor' } as const;
const POS_TR = { K: 'Kaleci', D: 'Defans', O: 'Orta saha', F: 'Forvet' } as const;
const fmt = (n: number) => n.toLocaleString('tr-TR');

export function PlayerDbPane() {
  const pool = useMemo(() => getPool(), []);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<PoolPlayer | null>(null);
  const hits = useMemo(() => pool.search.query(q, 30), [q, pool]);
  return (
    <section className="pdb" data-testid="pdb">
      <p className="muted">
        <b>{fmt(pool.players.length)}</b> futbolcu · {fmt(POOL_INFO.focusClubs)} ana kulüp (kariyerlerde toplam {fmt(pool.clubs.size)} takım) ·
        {' '}{fmt(POOL_INFO.active)} aktif · {fmt(POOL_INFO.retired)} emekli · veri tarihi {pool.asOf}.
        Kaynak: Wikidata (açık veri) ve Wikipedia; doğum tarihleri {fmt(POOL_INFO.birthVerified)} kayıtta Wikipedia ile karşılaştırılarak doğrulandı.
      </p>
      <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setSel(null); }} placeholder="Futbolcu ara (ör. Hagi, Alex de Souza, Puskás)" aria-label="Futbolcu veri tabanında ara" data-testid="pdb-search" />
      {!sel && q.trim().length >= 2 && (
        <ul className="pdb-list">
          {hits.length === 0 && <li className="muted">Sonuç yok.</li>}
          {hits.map((h) => (
            <li key={h.player.id}><button className="linkish" onClick={() => setSel(h.player)}>{h.player.name}</button>
              <span className="muted small"> · {[h.player.birth?.slice(0, 4), h.player.nationalities[0], STATUS_TR[h.player.status]].filter(Boolean).join(' · ')}</span></li>
          ))}
        </ul>
      )}
      {sel && <PlayerCard p={sel} onBack={() => setSel(null)} />}
    </section>
  );

  function PlayerCard({ p, onBack }: { p: PoolPlayer; onBack: () => void }) {
    const yrs = (s: Stint) => (s.from ? `${s.from}–${s.to ?? ''}` : 'yıl bilinmiyor');
    const stat = (s: Stint) => (s.apps !== undefined ? ` · ${s.apps} maç${s.goals !== undefined ? `, ${s.goals} gol` : ''}` : '');
    return (
      <article className="panel pdb-card" data-testid="pdb-card">
        <button className="btn ghost small" onClick={onBack}>← Sonuçlara dön</button>
        <h3>{p.name} <span className="muted small">({p.id})</span></h3>
        <dl>
          {p.fullName && <><dt>Tam adı</dt><dd>{p.fullName}</dd></>}
          {p.nameTr && <><dt>Türkçe adı</dt><dd>{p.nameTr}</dd></>}
          {p.aliases.length > 0 && <><dt>Diğer yazımlar</dt><dd>{p.aliases.join(', ')}</dd></>}
          <dt>Doğum</dt><dd>{p.birth || '—'}{p.verified.includes('birth') ? ' ✓ (Wikipedia ile aynı)' : ''}{p.death ? ` · Ölüm: ${p.death}` : ''}</dd>
          <dt>Milliyet</dt><dd>{p.nationalities.join(', ') || '—'}</dd>
          <dt>Mevki</dt><dd>{p.positions.join(', ') || (p.posGroup ? POS_TR[p.posGroup] : '—')}</dd>
          <dt>Durum</dt><dd>{STATUS_TR[p.status]}{p.statusBasis ? ` (${p.statusBasis})` : ''}</dd>
          <dt>{p.status === 'active' ? 'Güncel kulüp' : 'Son kulüp'}</dt><dd>{(p.currentClubId || p.lastClubId) ? clubName(pool, (p.currentClubId || p.lastClubId)!) : '—'}</dd>
        </dl>
        <h4>Kulüp kariyeri</h4>
        {p.clubs.length ? <ul>{[...p.clubs].sort((a, b) => (a.from ?? 9999) - (b.from ?? 9999)).map((s, i) => <li key={i}>{clubName(pool, s.clubId)} · {yrs(s)}{stat(s)}</li>)}</ul> : <p className="muted">Kayıt yok.</p>}
        <h4>Millî takım</h4>
        {p.national.length ? <ul>{p.national.map((s, i) => <li key={i}>{clubName(pool, s.clubId)} · {yrs(s)}{stat(s)}</li>)}</ul> : <p className="muted">Kayıt yok.</p>}
        <h4>Ödüller</h4>
        {p.awards.length ? <ul>{p.awards.map((a, i) => <li key={i}>{a.name}{a.year ? ` (${a.year})` : ''}</li>)}</ul> : <p className="muted">Kaynakta kayıt yok.</p>}
        <h4>Kaynaklar</h4>
        <ul>{p.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a></li>)}</ul>
        <p className="muted small">Son doğrulama/çekilme: {p.checkedAt}. Kısa kariyer: {careerLine(pool, p)}</p>
      </article>
    );
  }
}
