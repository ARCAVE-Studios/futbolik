/**
 * Kariyer Yolu futbolcu listesi.
 * Ham veri `careerData.ts` dosyasındadır (elle düzenlenmez; tools/players/build-career.mjs üretir).
 * Kaynak: her futbolcunun İngilizce Wikipedia bilgi kutusundaki A takım kariyeri (years/clubs alanları);
 * kulüp tanınırlığı: kulübün Wikidata'daki Wikipedia dil sayısı.
 */
import { CAREER_RAW } from './careerData';
import { buildClues, type CareerPlayer } from '../lib/career';
import type { Difficulty } from '../types';

export interface CareerRaw {
  asOf: string;
  /** [görünen ad, tanınırlık] */
  C: [string, number][];
  /** [qid, ad, wiki başlığı, seviye (0 kolay, 1 orta, 2 zor), düz dizi [kulüp, yıllar, kiralık(0/1)]*] */
  P: [string, string, string, number, (number | string)[]][];
}

const LEVELS: Difficulty[] = ['easy', 'medium', 'hard'];

export function materializeCareer(raw: CareerRaw): CareerPlayer[] {
  return raw.P.map(([qid, name, wiki, lvl, flat]) => {
    const stints = [];
    for (let i = 0; i < flat.length; i += 3) {
      const ci = flat[i] as number;
      stints.push({ club: raw.C[ci][0], key: String(ci), years: flat[i + 1] as string, loan: flat[i + 2] === 1, fame: raw.C[ci][1], order: i / 3 });
    }
    return { qid, name, wiki: wiki || name, level: LEVELS[lvl], clues: buildClues(stints) };
  });
}

export const CAREER_AS_OF = CAREER_RAW.asOf;
export const CAREER_PLAYERS: CareerPlayer[] = materializeCareer(CAREER_RAW as CareerRaw);
export const CAREER_COUNTS: Record<Difficulty, number> = {
  easy: CAREER_PLAYERS.filter((p) => p.level === 'easy').length,
  medium: CAREER_PLAYERS.filter((p) => p.level === 'medium').length,
  hard: CAREER_PLAYERS.filter((p) => p.level === 'hard').length,
};
