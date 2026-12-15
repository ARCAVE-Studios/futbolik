import { describe, it, expect, beforeEach } from 'vitest';
import { ONBOARDING_KEY, SLIDES, completeOnboarding, resetOnboardingDecision, shouldShowOnboarding, slidesFor, swipeTarget } from '../src/lib/onboarding';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  resetOnboardingDecision();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; },
  } as Storage;
});

describe('ilk açılış tanıtımı', () => {
  it('yeni kurulumda gösterilir, bitirince bir daha gösterilmez', () => {
    expect(shouldShowOnboarding()).toBe(true);
    completeOnboarding('finish');
    expect(shouldShowOnboarding()).toBe(false);
    resetOnboardingDecision();
    expect(shouldShowOnboarding()).toBe(false);
  });
  it('"Geç" de kalıcıdır', () => {
    expect(shouldShowOnboarding()).toBe(true);
    completeOnboarding('skip');
    expect(JSON.parse(mem.get(ONBOARDING_KEY)!)).toMatchObject({ done: true, how: 'skip' });
    resetOnboardingDecision();
    expect(shouldShowOnboarding()).toBe(false);
  });
  it('yarıda kapatılırsa, arada başka veri yazılsa da bir sonraki açılışta yine gösterilir', () => {
    expect(shouldShowOnboarding()).toBe(true);
    mem.set('fsg.jokers.v1', '{}');
    resetOnboardingDecision();
    expect(shouldShowOnboarding()).toBe(true);
  });
  it('tanıtımdan önce oynamış eski kullanıcıya gösterilmez', () => {
    mem.set('fsg.history.v1', '[]');
    expect(shouldShowOnboarding()).toBe(false);
    resetOnboardingDecision();
    expect(shouldShowOnboarding()).toBe(false);
  });
  it('başka uygulamaların kayıtları yeni kullanıcı saymayı bozmaz', () => {
    mem.set('sb-auth-token', 'x');
    expect(shouldShowOnboarding()).toBe(true);
  });
  it('bozuk kayıt yeni kurulum gibi davranır', () => {
    mem.set(ONBOARDING_KEY, '{bozuk');
    expect(shouldShowOnboarding()).toBe(true);
  });
});

describe('tanıtım kartları', () => {
  it('hoş geldin kartıyla başlar, her mod bir kez yer alır', () => {
    expect(SLIDES[0].id).toBe('welcome');
    const ids = SLIDES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['hl', 'gf', 'kp', 'cw', 'yakin', 'teams', 'tabu', 'online']) expect(ids).toContain(id);
    for (const s of SLIDES) expect(s.text.length).toBeGreaterThan(40);
  });
  it('çevrimiçi kapalıyken Online kartı çıkmaz', () => {
    expect(slidesFor(false).some((s) => s.id === 'online')).toBe(false);
    expect(slidesFor(true).some((s) => s.id === 'online')).toBe(true);
  });
});

describe('kaydırma', () => {
  it('yeterince uzun kaydırma ya da hızlı fiske kart değiştirir', () => {
    expect(swipeTarget(2, 8, -120, 400, 400)).toBe(3);
    expect(swipeTarget(2, 8, 120, 400, 400)).toBe(1);
    expect(swipeTarget(2, 8, -40, 400, 60)).toBe(3);
  });
  it('kısa ve yavaş hareket kartta kalır; uçlarda dışarı taşmaz', () => {
    expect(swipeTarget(2, 8, -30, 400, 600)).toBe(2);
    expect(swipeTarget(0, 8, 200, 400, 300)).toBe(0);
    expect(swipeTarget(7, 8, -200, 400, 300)).toBe(7);
  });
});
