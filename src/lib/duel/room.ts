/**
 * Çevrimiçi düello odaları: Supabase tarafı (yalnızca web derlemesi, __SUPABASE__).
 *
 *  - Oda kurma/katılma/çıkma: supabase/migrations/002_duel_rooms.sql içindeki RPC fonksiyonları.
 *  - Oyun trafiği: Realtime özel kanalı "duel:<KOD>" (Broadcast = mesajlar, Presence = kim bağlı).
 *    Kanala yalnızca odanın iki üyesi bağlanabilir (realtime.messages RLS kuralları).
 */
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from '../supabase';
import { ROOM_MODES, type NetMsg, type DuelTransport, type LinkStatus, type Role, type RoomMode } from './online';

export interface RoomInfo {
  code: string;
  mode: RoomMode;
  role: Role;
  hostName: string;
  guestName: string | null;
  /** "Rakip bul" ile otomatik eşleşilen oda (kod paylaşılmaz) */
  matched?: boolean;
}

export type RoomErrorReason = 'auth' | 'not_found' | 'full' | 'rate' | 'network' | 'unavailable' | 'setup';

export class RoomError extends Error {
  constructor(readonly reason: RoomErrorReason, message?: string) { super(message || reason); }
}

export const ROOM_ERROR_TEXT: Record<RoomErrorReason, string> = {
  auth: 'Online oynamak için giriş yapmalısın.',
  not_found: 'Bu kodla açık bir oda bulunamadı. Kodu kontrol et ya da arkadaşından yeni kod iste.',
  full: 'Bu odada zaten iki oyuncu var.',
  rate: 'Kısa sürede çok fazla oda kurdun. Biraz sonra tekrar dene.',
  network: 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.',
  unavailable: 'Online oyun şu an kullanılamıyor.',
  setup: 'Online oda sistemi sunucuda henüz kurulmamış.',
};

function toRoomError(e: unknown): RoomError {
  const err = e as { message?: string; code?: string } | null;
  const m = `${err?.message || ''} ${err?.code || ''}`;
  if (/auth_required|28000|JWT/i.test(m)) return new RoomError('auth');
  if (/room_not_found|P0002/.test(m)) return new RoomError('not_found');
  if (/room_full|53400/.test(m)) return new RoomError('full');
  if (/rate_limited|54000/.test(m)) return new RoomError('rate');
  if (/PGRST202|Could not find the function|42883/.test(m)) return new RoomError('setup');
  if (/fetch|network|Failed|abort/i.test(m)) return new RoomError('network');
  return new RoomError('unavailable', err?.message);
}

/** RPC yanıtını doğrular */
export function parseRoom(v: unknown): RoomInfo {
  const r = (v || {}) as Record<string, unknown>;
  const code = typeof r.code === 'string' ? r.code : '';
  const mode = ROOM_MODES.includes(r.mode as RoomMode) ? (r.mode as RoomMode) : null;
  const role = r.role === 'host' || r.role === 'guest' ? r.role : null;
  if (!code || !mode || !role) throw new RoomError('unavailable', 'Geçersiz oda yanıtı');
  const name = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, 40) : null);
  return { code, mode, role, hostName: name(r.host_name) || 'Oyuncu', guestName: name(r.guest_name) };
}

async function client(): Promise<SupabaseClient> {
  const sb = await getSupabase();
  if (!sb) throw new RoomError('unavailable');
  return sb;
}

/** `timeoutMs`: yanıt bu sürede gelmezse istek iptal edilir (network hatası) */
async function rpc(fn: string, args: Record<string, unknown>, timeoutMs?: number): Promise<unknown> {
  const sb = await client();
  let res;
  const abort = timeoutMs ? new AbortController() : null;
  const timer = abort ? setTimeout(() => abort.abort(), timeoutMs) : undefined;
  try { res = await (abort ? sb.rpc(fn, args).abortSignal(abort.signal) : sb.rpc(fn, args)); } catch (e) { throw toRoomError(e); } finally { clearTimeout(timer); }
  if (res.error) throw toRoomError(res.error);
  return res.data;
}

export async function createRoom(mode: RoomMode): Promise<RoomInfo> {
  return parseRoom(await rpc('create_duel_room', { p_mode: mode }));
}

export async function joinRoom(code: string): Promise<RoomInfo> {
  return parseRoom(await rpc('join_duel_room', { p_code: code }));
}

/** Askıda kalan bir istek aramayı durdurmasın */
const FIND_TIMEOUT_MS = 8000;

/** Arama sırasında geçici sayılan hatalar: arama bitmez, sonraki turda yeniden denenir */
export const isTransient = (e: unknown) => !(e instanceof RoomError) || e.reason === 'network' || e.reason === 'unavailable';

/** Oda kapandı mı? (rakip vazgeçti). Emin olunamazsa (ağ hatası) false. */
export async function isRoomClosed(code: string): Promise<boolean> {
  try {
    const { data, error } = await (await client()).from('duel_rooms').select('status').eq('code', code).maybeSingle();
    return !error && (!data || data.status === 'closed');
  } catch { return false; }
}

/**
 * "Rakip bul": kuyruğa girer / kuyruktaki kaydı tazeler (supabase/migrations/014_matchmaking_hardening.sql, find_match).
 * Rakip bulunduysa oda bilgisini, yoksa null döner. Bekleyen oyuncu bunu MATCH_POLL_MS aralıkla çağırır;
 * her çağrı aynı zamanda "hâlâ buradayım" sinyalidir (15 sn sinyal vermeyen kuyruktan düşer).
 */
export async function findMatch(mode: RoomMode, version: string): Promise<RoomInfo | null> {
  const r = (await rpc('find_match', { p_mode: mode, p_ver: version }, FIND_TIMEOUT_MS)) as { status?: string; room?: unknown } | null;
  if (r?.status !== 'matched') return null;
  return { ...parseRoom(r.room), matched: true };
}

/** Aramadan vazgeç (o anda eşleşmiş ama oda alınmamışsa oda kapanır, rakip aramaya devam eder) */
export async function cancelMatch(): Promise<void> {
  try { await rpc('cancel_match', {}); } catch { /* önemsiz: 15 sn sinyal gelmeyince kuyruktan düşülür */ }
}

export async function leaveRoom(code: string): Promise<void> {
  try { await rpc('leave_duel_room', { p_code: code }); } catch { /* çıkışta hata önemsiz */ }
}

/**
 * Supabase Realtime kanalı üzerinde DuelTransport.
 * Kopan WebSocket'i supabase-js kendisi yeniden bağlar; `reconnect()` kanalı baştan açar (ör. sekme uykudan döndüğünde).
 */
export class SupabaseTransport implements DuelTransport {
  private ch: RealtimeChannel | null = null;
  private msgFns: ((m: NetMsg) => void)[] = [];
  private presFns: ((ids: string[]) => void)[] = [];
  private statFns: ((s: LinkStatus) => void)[] = [];
  private status: LinkStatus = 'connecting';
  private closed = false;
  private onVisible = () => { if (document.visibilityState === 'visible' && this.status !== 'online') this.reconnect(); };

  constructor(private sb: SupabaseClient, private code: string, readonly selfId: string) {
    this.open();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisible);
  }

  private setStatus(s: LinkStatus) {
    if (s === this.status) return;
    this.status = s;
    for (const f of this.statFns) f(s);
  }

  private open() {
    const ch = this.sb.channel(`duel:${this.code}`, {
      config: { private: true, broadcast: { self: false, ack: false }, presence: { key: this.selfId, enabled: true } },
    });
    this.ch = ch;
    ch.on('broadcast', { event: 'm' }, ({ payload }) => { if (this.ch === ch) for (const f of this.msgFns) f(payload as NetMsg); });
    ch.on('presence', { event: 'sync' }, () => {
      if (this.ch !== ch) return;
      const ids = Object.keys(ch.presenceState());
      for (const f of this.presFns) f(ids);
    });
    // Özel kanal için oturum jetonunun Realtime'a iletildiğinden emin ol
    void this.sb.realtime.setAuth().catch(() => {}).then(() => {
      if (this.ch !== ch || this.closed) return;
      ch.subscribe((st) => {
        if (this.ch !== ch || this.closed) return;
        if (st === 'SUBSCRIBED') {
          void ch.track({ at: Date.now() }).catch(() => {});
          this.setStatus('online');
        } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') {
          this.setStatus('offline');
        }
      });
    });
  }

  send(msg: NetMsg) {
    if (!this.ch || this.closed) return;
    void this.ch.send({ type: 'broadcast', event: 'm', payload: msg }).catch(() => {});
  }

  onMessage(f: (m: NetMsg) => void) { this.msgFns.push(f); }
  onPresence(f: (ids: string[]) => void) { this.presFns.push(f); }
  onStatus(f: (s: LinkStatus) => void) { this.statFns.push(f); }

  reconnect() {
    if (this.closed) return;
    const old = this.ch;
    this.ch = null;
    this.setStatus('connecting');
    // Aynı adlı kanal tamamen kapanmadan yenisi açılmasın (supabase-js aynı konudaki kanalı yeniden kullanır)
    void (old ? this.sb.removeChannel(old).catch(() => {}) : Promise.resolve()).then(() => { if (!this.closed && !this.ch) this.open(); });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisible);
    const ch = this.ch;
    this.ch = null;
    if (ch) void this.sb.removeChannel(ch).catch(() => {});
  }
}

export async function openTransport(code: string, userId: string): Promise<DuelTransport> {
  return new SupabaseTransport(await client(), code, userId);
}
