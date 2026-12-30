/**
 * Camada de dados unificada:
 * 1) Modo 'relay' (PADRÃO — funciona na hora em dois celulares diferentes com código aleatório,
 *    criptografia AES-256-GCM ponta a ponta via relays públicos NIP-78, sem configurar servidor).
 * 2) Modo 'supabase' (opcional — quando SUPABASE_URL e SUPABASE_ANON_KEY estão configurados).
 */

import { RelaySyncClient, normalizeCode, formatCode, getDeviceId } from './relay-sync.js';

const CFG_KEY = 'missoes_supabase_cfg_v1';
const RELAY_SESSION_KEY = 'missoes_relay_session_v1';
const CHANNEL_NAME = 'missoes_a_dois_sync_v2';

const STATUS_RANK = {
  nova: 1,
  aceita: 2,
  aguardando_confirmacao: 3,
  concluida: 4
};

function readConfig() {
  const fileCfg = window.MISSOES_CONFIG || {};
  let localCfg = {};
  try {
    localCfg = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
  } catch {}
  return {
    url: (localCfg.url || fileCfg.SUPABASE_URL || '').trim().replace(/\/+$/, ''),
    anonKey: (localCfg.anonKey || fileCfg.SUPABASE_ANON_KEY || '').trim()
  };
}

export function saveSupabaseConfig(url, anonKey) {
  localStorage.setItem(
    CFG_KEY,
    JSON.stringify({ url: (url || '').trim().replace(/\/+$/, ''), anonKey: (anonKey || '').trim() })
  );
}

export function clearSupabaseConfig() {
  localStorage.removeItem(CFG_KEY);
}

export function generateCoupleCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const raw = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  return formatCode(raw);
}

export { formatCode, normalizeCode };

export async function compressImageFile(file, maxSide = 640, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido.'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        canvas.toBlob((blob) => resolve({ blob, dataUrl }), 'image/jpeg', quality);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function genId() {
  return 'm_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
}

function genShortCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => chars[x % chars.length]).join('');
}

function roomCacheKey(cleanCode) {
  return `missoes_room_cache_${cleanCode}`;
}

export class MissionStore {
  constructor(onUpdate, onRelayStatus) {
    this.onUpdate = onUpdate;
    this.onRelayStatus = onRelayStatus || (() => {});
    this.cfg = readConfig();
    this.mode = this.cfg.url && this.cfg.anonKey ? 'supabase' : 'relay';
    this.sb = null;
    this.relay = null;
    this.deviceId = getDeviceId();
    this.user = null;
    this.couple = null;
    this.missions = [];
    this.missionsMap = new Map();
    this.channel = null;
    this.bc = null;
    this.connectedRelays = 0;
  }

  isSupabase() {
    return this.mode === 'supabase';
  }

  isRelay() {
    return this.mode === 'relay';
  }

  getConfig() {
    return readConfig();
  }

  getInviteUrl() {
    const code = this.couple?.invite_code || '';
    if (!code) return location.href.split('?')[0];
    const base = `${location.origin}${location.pathname}`;
    return `${base}?sala=${encodeURIComponent(code)}`;
  }

  async init() {
    if (this.mode === 'supabase') {
      try {
        const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
        this.sb = createClient(this.cfg.url, this.cfg.anonKey);
        const { data } = await this.sb.auth.getSession();
        if (data?.session?.user) {
          this.user = { id: data.session.user.id, email: data.session.user.email };
          await this._loadSupabaseCouple();
          if (this.couple) {
            await this.refresh();
            this._subscribeRealtime();
          }
        }
        return;
      } catch (e) {
        console.warn('Falha ao iniciar Supabase, usando modo código:', e);
        this.mode = 'relay';
      }
    }

    // Modo padrão 'relay' com BroadcastChannel como atalho instantâneo entre abas do mesmo aparelho
    this.bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
    if (this.bc) {
      this.bc.onmessage = (ev) => {
        if (!this.couple || ev.data?.code !== normalizeCode(this.couple.invite_code)) return;
        if (ev.data.kind === 'meta' && ev.data.payload) {
          this._mergeMeta(ev.data.payload);
          this.onUpdate?.('remote');
        } else if (ev.data.kind === 'mission' && ev.data.payload) {
          if (this._mergeMission(ev.data.payload)) {
            this.onUpdate?.('remote');
          }
        }
      };
    }

    // Restaura sessão salva neste aparelho
    try {
      const saved = JSON.parse(localStorage.getItem(RELAY_SESSION_KEY) || 'null');
      if (saved?.code && saved?.role) {
        const clean = normalizeCode(saved.code);
        this._restoreRoomCache(clean);
        this.user = { id: saved.deviceId || this.deviceId, role: saved.role };
        if (!this.couple) {
          this.couple = {
            id: `room_${clean}`,
            invite_code: formatCode(clean),
            partner_a_id: saved.role === 'ela' ? this.user.id : null,
            partner_b_id: saved.role === 'ele' ? this.user.id : null,
            partner_a_name: saved.role === 'ela' ? saved.name || 'Ela' : 'Ela',
            partner_b_name: saved.role === 'ele' ? saved.name || 'Ele' : 'Ele',
            updated_at: Date.now()
          };
        }
        await this._connectRelay(clean);
        this.relay.waitInitialSync(2000).then(() => {
          this.onUpdate?.('init');
        });
      }
    } catch {}
  }

  _persistRoomCache() {
    if (!this.couple?.invite_code) return;
    const clean = normalizeCode(this.couple.invite_code);
    try {
      localStorage.setItem(
        roomCacheKey(clean),
        JSON.stringify({ couple: this.couple, missions: this.missions })
      );
    } catch {}
  }

  _restoreRoomCache(cleanCode) {
    try {
      const cached = JSON.parse(localStorage.getItem(roomCacheKey(cleanCode)) || 'null');
      if (cached?.couple) this.couple = cached.couple;
      if (Array.isArray(cached?.missions)) {
        this.missionsMap.clear();
        cached.missions.forEach((m) => this.missionsMap.set(m.id, m));
        this._syncMissionsArray();
      }
    } catch {}
  }

  _syncMissionsArray() {
    this.missions = Array.from(this.missionsMap.values())
      .map((m) => ({ ...m, proof_photo_url: m.proof_photo_path || '' }))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  _mergeMeta(meta) {
    if (!meta || !meta.invite_code) return;
    const curTime = this.couple?.updated_at || 0;
    const nextTime = meta.updated_at || 0;
    const base = this.couple || {};
    if (nextTime >= curTime) {
      this.couple = {
        ...base,
        ...meta,
        partner_a_id: meta.partner_a_id || base.partner_a_id || null,
        partner_b_id: meta.partner_b_id || base.partner_b_id || null,
        partner_a_name: meta.partner_a_name || base.partner_a_name || 'Ela',
        partner_b_name: meta.partner_b_name || base.partner_b_name || 'Ele'
      };
    } else {
      this.couple = {
        ...meta,
        ...base,
        partner_a_id: base.partner_a_id || meta.partner_a_id || null,
        partner_b_id: base.partner_b_id || meta.partner_b_id || null
      };
    }
    this._persistRoomCache();
  }

  _mergeMission(incoming) {
    if (!incoming?.id) return false;
    const prev = this.missionsMap.get(incoming.id);
    if (prev) {
      const prevT = new Date(prev.updated_at || prev.created_at || 0).getTime();
      const nextT = new Date(incoming.updated_at || incoming.created_at || 0).getTime();
      const prevR = STATUS_RANK[prev.status] || 0;
      const nextR = STATUS_RANK[incoming.status] || 0;
      if (nextT < prevT) return false;
      if (nextT === prevT && nextR <= prevR) return false;
    }
    this.missionsMap.set(incoming.id, incoming);
    this._syncMissionsArray();
    this._persistRoomCache();
    return true;
  }

  async _connectRelay(cleanCode) {
    if (this.relay) this.relay.close();
    this.relay = new RelaySyncClient(cleanCode, {
      onStatus: (connected, total) => {
        this.connectedRelays = connected;
        this.onRelayStatus(connected, total);
      },
      onPayload: (dTag, data) => {
        if (dTag.endsWith(':meta')) {
          this._mergeMeta(data);
          this.onUpdate?.('remote');
        } else if (dTag.includes(':m:')) {
          if (this._mergeMission(data)) {
            this.onUpdate?.('remote');
          }
        }
      }
    });
    await this.relay.connect();
  }

  _broadcastLocal(kind, payload) {
    if (!this.bc || !this.couple?.invite_code) return;
    this.bc.postMessage({
      code: normalizeCode(this.couple.invite_code),
      kind,
      payload
    });
  }

  async createRelayRoom(role, myName, rawCode) {
    const clean = normalizeCode(rawCode || generateCoupleCode());
    if (clean.length < 6) return { ok: false, error: 'Código precisa ter pelo menos 6 caracteres.' };
    const formatted = formatCode(clean);
    const name = (myName || '').trim() || (role === 'ela' ? 'Ela' : 'Ele');

    this.missionsMap.clear();
    this._syncMissionsArray();
    this.user = { id: this.deviceId, role };
    this.couple = {
      id: `room_${clean}`,
      invite_code: formatted,
      partner_a_id: role === 'ela' ? this.deviceId : null,
      partner_b_id: role === 'ele' ? this.deviceId : null,
      partner_a_name: role === 'ela' ? name : 'Ela',
      partner_b_name: role === 'ele' ? name : 'Ele',
      updated_at: Date.now()
    };

    localStorage.setItem(RELAY_SESSION_KEY, JSON.stringify({
      code: formatted,
      role,
      name,
      deviceId: this.deviceId
    }));
    this._persistRoomCache();

    await this._connectRelay(clean);
    await this.relay.publish('meta', this.couple).catch(() => {});
    this._broadcastLocal('meta', this.couple);
    this.onUpdate?.('auth');
    return { ok: true, code: formatted };
  }

  async joinRelayRoom(rawCode, role, myName) {
    const clean = normalizeCode(rawCode);
    if (clean.length < 6) {
      return { ok: false, error: 'Digite o código completo que você recebeu.' };
    }
    const formatted = formatCode(clean);
    const name = (myName || '').trim() || (role === 'ela' ? 'Ela' : 'Ele');

    this.missionsMap.clear();
    this.couple = null;
    this._restoreRoomCache(clean);

    await this._connectRelay(clean);
    await this.relay.waitInitialSync(2600);

    // Verifica limite estrito de 2 aparelhos por sala
    const aTaken = this.couple?.partner_a_id && this.couple.partner_a_id !== this.deviceId;
    const bTaken = this.couple?.partner_b_id && this.couple.partner_b_id !== this.deviceId;
    if (aTaken && bTaken) {
      this.relay.close();
      this.relay = null;
      return { ok: false, error: 'Essa sala já está ocupada por duas pessoas.' };
    }
    if (role === 'ela' && aTaken) {
      this.relay.close();
      this.relay = null;
      return { ok: false, error: `O papel "Ela" já está com ${this.couple.partner_a_name}. Escolha "Ele".` };
    }
    if (role === 'ele' && bTaken) {
      this.relay.close();
      this.relay = null;
      return { ok: false, error: `O papel "Ele" já está com ${this.couple.partner_b_name}. Escolha "Ela".` };
    }

    this.user = { id: this.deviceId, role };
    const base = this.couple || {
      id: `room_${clean}`,
      invite_code: formatted,
      partner_a_id: null,
      partner_b_id: null,
      partner_a_name: 'Ela',
      partner_b_name: 'Ele'
    };
    this.couple = {
      ...base,
      invite_code: formatted,
      partner_a_id: role === 'ela' ? this.deviceId : base.partner_a_id,
      partner_b_id: role === 'ele' ? this.deviceId : base.partner_b_id,
      partner_a_name: role === 'ela' ? name : base.partner_a_name,
      partner_b_name: role === 'ele' ? name : base.partner_b_name,
      updated_at: Date.now()
    };

    localStorage.setItem(RELAY_SESSION_KEY, JSON.stringify({
      code: formatted,
      role,
      name,
      deviceId: this.deviceId
    }));
    this._persistRoomCache();
    this.relay.publish('meta', this.couple).catch(() => {});
    this._broadcastLocal('meta', this.couple);
    this.onUpdate?.('auth');
    return { ok: true, code: formatted };
  }

  async signInSupabase(email, password, isSignUp) {
    if (!this.sb) return { ok: false, error: 'Supabase não está configurado.' };
    const res = isSignUp
      ? await this.sb.auth.signUp({ email, password })
      : await this.sb.auth.signInWithPassword({ email, password });
    if (res.error) return { ok: false, error: res.error.message };
    if (!res.data.user) return { ok: false, error: 'Confirme seu e-mail antes de entrar.' };
    this.user = { id: res.data.user.id, email: res.data.user.email };
    await this._loadSupabaseCouple();
    if (this.couple) {
      await this.refresh();
      this._subscribeRealtime();
    }
    this.onUpdate?.('auth');
    return { ok: true };
  }

  async _loadSupabaseCouple() {
    if (!this.sb || !this.user) return;
    const { data } = await this.sb
      .from('couples')
      .select('*')
      .or(`partner_a_id.eq.${this.user.id},partner_b_id.eq.${this.user.id}`)
      .limit(1);
    this.couple = data?.[0] || null;
  }

  async createCoupleRoom(herName) {
    if (this.mode !== 'supabase' || !this.sb || !this.user) return { ok: false };
    const code = genShortCode();
    const { data, error } = await this.sb
      .from('couples')
      .insert({
        invite_code: code,
        partner_a_id: this.user.id,
        partner_a_name: (herName || 'Ela').trim()
      })
      .select()
      .single();
    if (error) return { ok: false, error: error.message };
    this.couple = data;
    await this.refresh();
    this._subscribeRealtime();
    this.onUpdate?.('auth');
    return { ok: true };
  }

  async joinCoupleRoom(code, hisName) {
    if (this.mode !== 'supabase' || !this.sb || !this.user) return { ok: false };
    const { data, error } = await this.sb.rpc('join_couple_by_code', {
      code: (code || '').trim().toUpperCase(),
      display_name: (hisName || 'Ele').trim()
    });
    if (error) return { ok: false, error: error.message };
    this.couple = data;
    await this.refresh();
    this._subscribeRealtime();
    this.onUpdate?.('auth');
    return { ok: true };
  }

  _subscribeRealtime() {
    if (!this.sb || !this.couple) return;
    if (this.channel) this.sb.removeChannel(this.channel);
    this.channel = this.sb
      .channel(`missions_${this.couple.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'missions', filter: `couple_id=eq.${this.couple.id}` },
        async () => {
          await this.refresh();
          this.onUpdate?.('remote');
        }
      )
      .subscribe();
  }

  getRole() {
    if (!this.user) return 'ela';
    if (this.mode === 'relay') return this.user.role || 'ela';
    if (!this.couple) return 'ela';
    return this.couple.partner_a_id === this.user.id ? 'ela' : 'ele';
  }

  getHerName() {
    return this.couple?.partner_a_name || 'Ela';
  }

  getHisName() {
    return this.couple?.partner_b_name || 'Ele';
  }

  async updateNames(herName, hisName) {
    const cleanHer = (herName || 'Ela').trim();
    const cleanHis = (hisName || 'Ele').trim();
    if (this.mode === 'supabase' && this.sb && this.couple) {
      const { data, error } = await this.sb
        .from('couples')
        .update({ partner_a_name: cleanHer, partner_b_name: cleanHis })
        .eq('id', this.couple.id)
        .select()
        .single();
      if (!error && data) this.couple = data;
    } else if (this.couple) {
      this.couple = {
        ...this.couple,
        partner_a_name: cleanHer,
        partner_b_name: cleanHis,
        updated_at: Date.now()
      };
      this._persistRoomCache();
      this.relay?.publish('meta', this.couple).catch(() => {});
      this._broadcastLocal('meta', this.couple);
    }
    this.onUpdate?.('local');
  }

  async refresh() {
    if (this.mode === 'supabase' && this.sb && this.couple) {
      const { data } = await this.sb
        .from('missions')
        .select('*')
        .eq('couple_id', this.couple.id)
        .order('created_at', { ascending: false });
      const rows = data || [];
      for (const m of rows) {
        if (m.proof_photo_path && !m.proof_photo_path.startsWith('data:')) {
          const { data: s } = await this.sb.storage
            .from('mission-proofs')
            .createSignedUrl(m.proof_photo_path, 3600);
          m.proof_photo_url = s?.signedUrl || '';
        }
      }
      this.missions = rows;
    } else {
      this._syncMissionsArray();
    }
  }

  async createMission({ title, details, dueDate }) {
    const cleanTitle = (title || '').trim();
    if (!cleanTitle) return { ok: false, error: 'Escreva um título para a missão.' };
    if (this.mode === 'supabase' && this.sb && this.couple) {
      const { error } = await this.sb.from('missions').insert({
        couple_id: this.couple.id,
        created_by: this.user.id,
        title: cleanTitle,
        details: (details || '').trim(),
        due_date: dueDate || null,
        status: 'nova'
      });
      if (error) return { ok: false, error: error.message };
      await this.refresh();
    } else {
      const nowIso = new Date().toISOString();
      const mission = {
        id: genId(),
        couple_id: this.couple.id,
        created_by: this.user.id,
        title: cleanTitle,
        details: (details || '').trim(),
        due_date: dueDate || null,
        status: 'nova',
        proof_photo_path: '',
        proof_note: '',
        created_at: nowIso,
        updated_at: nowIso,
        accepted_at: null,
        submitted_at: null,
        completed_at: null
      };
      this.missionsMap.set(mission.id, mission);
      this._syncMissionsArray();
      this._persistRoomCache();
      this._broadcastLocal('mission', mission);
      this.relay?.publish(`m:${mission.id}`, mission).catch(() => {});
    }
    this.onUpdate?.('created');
    return { ok: true };
  }

  async acceptMission(id) {
    await this._updateMission(id, { status: 'aceita', accepted_at: new Date().toISOString() });
    this.onUpdate?.('local');
  }

  async submitMission(id, { file, note }) {
    let photoPath = '';
    if (file) {
      const isSb = this.mode === 'supabase';
      const { blob, dataUrl } = await compressImageFile(
        file,
        isSb ? 1080 : 620,
        isSb ? 0.82 : 0.7
      );
      if (isSb && this.sb && this.couple) {
        const path = `${this.couple.id}/${id}_${Date.now()}.jpg`;
        const { error } = await this.sb.storage
          .from('mission-proofs')
          .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
        if (error) return { ok: false, error: `Erro ao enviar foto: ${error.message}` };
        photoPath = path;
      } else {
        photoPath = dataUrl;
      }
    }
    const patch = {
      status: 'aguardando_confirmacao',
      proof_note: (note || '').trim(),
      submitted_at: new Date().toISOString()
    };
    if (photoPath) patch.proof_photo_path = photoPath;
    await this._updateMission(id, patch);
    this.onUpdate?.('local');
    return { ok: true };
  }

  async requestAdjustment(id) {
    await this._updateMission(id, { status: 'aceita' });
    this.onUpdate?.('local');
  }

  async confirmMission(id) {
    await this._updateMission(id, { status: 'concluida', completed_at: new Date().toISOString() });
    this.onUpdate?.('confirmed');
  }

  async _updateMission(id, patch) {
    if (this.mode === 'supabase' && this.sb) {
      await this.sb.from('missions').update(patch).eq('id', id);
      await this.refresh();
    } else {
      const prev = this.missionsMap.get(id);
      if (!prev) return;
      const updated = { ...prev, ...patch, updated_at: new Date().toISOString() };
      this.missionsMap.set(id, updated);
      this._syncMissionsArray();
      this._persistRoomCache();
      this._broadcastLocal('mission', updated);
      this.relay?.publish(`m:${updated.id}`, updated).catch(() => {});
    }
  }

  async signOut() {
    if (this.mode === 'supabase' && this.sb) {
      await this.sb.auth.signOut();
      if (this.channel) this.sb.removeChannel(this.channel);
    } else {
      localStorage.removeItem(RELAY_SESSION_KEY);
      if (this.relay) {
        this.relay.close();
        this.relay = null;
      }
    }
    this.user = null;
    this.couple = null;
    this.missions = [];
    this.missionsMap.clear();
    this.onUpdate?.('auth');
  }
}
