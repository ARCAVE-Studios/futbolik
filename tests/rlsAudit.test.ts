import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// 012_rls_audit.sql her tabloda RLS'i açıkça açmalı; yeni bir betik tablo eklerse bu test hatırlatır.
const dir = join(__dirname, '..', 'supabase', 'migrations');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
const audit = readFileSync(join(dir, '012_rls_audit.sql'), 'utf8').replace(/--.*$/gm, ''); // yorumlar hariç

describe('Supabase RLS denetimi (012)', () => {
  const tables = new Set<string>();
  for (const f of files) {
    const sql = readFileSync(join(dir, f), 'utf8');
    for (const m of sql.matchAll(/create table if not exists public\.(\w+)/gi)) tables.add(m[1]);
  }

  it('betiklerdeki her tablo 012 içinde RLS ile açılır', () => {
    expect(tables.size).toBeGreaterThan(0);
    for (const t of tables) {
      expect(audit, `public.${t} için RLS satırı yok`).toMatch(new RegExp(`alter table public\\.${t}\\s+enable row level security`));
    }
  });

  it('her tablo kendi betiğinde de RLS ile oluşturulur', () => {
    for (const f of files) {
      const sql = readFileSync(join(dir, f), 'utf8');
      for (const m of sql.matchAll(/create table if not exists public\.(\w+)/gi)) {
        expect(sql, `${f}: public.${m[1]} RLS açılmıyor`).toMatch(new RegExp(`alter table public\\.${m[1]}\\s+enable row level security`));
      }
    }
  });

  it('012 profiles tablosunu tüm sütunlarıyla herkese açmaz', () => {
    expect(audit).not.toMatch(/grant select on public\.profiles/i);
    expect(audit).toMatch(/revoke all on public\.profiles from anon, authenticated/);
  });
});
