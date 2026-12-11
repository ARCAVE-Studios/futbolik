export type Category = 'transfer' | 'player' | 'club' | 'league' | 'tournament';
export type Difficulty = 'easy' | 'medium' | 'hard';

export interface Question {
  id: string;
  text: string;
  answer: number;
  unit: string;
  category: Category;
  difficulty: Difficulty;
  sourceName: string;
  sourceUrl: string;
  validAsOf: string;
  /** Ölçüm tanımı: cevabın tam olarak neyi saydığı (ör. "yalnızca lig golleri"). */
  measure?: string;
  explanation: string;
}

export interface PlayerGuess { value: number; error: number }

export interface RoundResult {
  round: number;
  question: Question;
  guesses: [PlayerGuess, PlayerGuess];
  winner: 0 | 1 | null; // null = berabere (ikisi de tam isabet ya da eşit uzaklık)
  /** Bu raundda kazanılan puanlar: tam isabet 2, en yakın yanlış tahmin 1, diğer 0. */
  points: [number, number];
}

export interface GameSettings {
  names: [string, string];
  rounds: number;
  categories: Category[];
  difficulties: Difficulty[];
}

export interface GameRecord {
  id: string;
  date: string;
  names: [string, string];
  scores: [number, number];
  rounds: number;
  winner: 0 | 1 | null;
  mode?: 'classic' | 'daily';
}

export const CATEGORY_LABEL: Record<Category, string> = {
  transfer: 'Transfer ve Ekonomi',
  player: 'Futbolcu İstatistikleri',
  club: 'Kulüp İstatistikleri',
  league: 'Lig İstatistikleri',
  tournament: 'Turnuvalar',
};
export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Kolay', medium: 'Orta', hard: 'Zor' };
export const CATEGORIES: Category[] = ['transfer', 'player', 'club', 'league', 'tournament'];
export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
