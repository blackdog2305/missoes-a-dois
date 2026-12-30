/**
 * Camada de dados dupla:
 * 1) Modo Supabase (quando SUPABASE_URL e SUPABASE_ANON_KEY estão preenchidos)
 *    — login real, sala restrita a 2 contas (RLS), foto no bucket privado e Realtime.
 * 2) Modo teste local (BroadcastChannel + localStorage)
 *    — funciona direto em 2 abas/sessões no navegador para testar todo o fluxo sem configurar servidor.
 */

const CFG_KEY = 'missoes_supabase_cfg_v1';
const LOCAL_DB_KEY = 'missoes_local_db_v1';
const LOCAL_SESSION_KEY = 'missoes_local_session_v1';
const CHANNEL_NAME = 'missoes_a_dois_sync_v1';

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

export async function compressImageFile(file, maxSide = 1080, quality = 0.82) {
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
        canvas.toBlob(
          (blob) => resolve({ blob, dataUrl }),
          'image/jpeg',
          quality
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function genId() {
  return 'm_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export class MissionStore {
  constructor(onUpdate) {
    this.onUpdate = onUpdate;
    this.cfg = readConfig();
    this.mode = this.cfg.url && this.cfg.anonKey ? 'supabase' : 'local';
    this.sb = null;
    this.user = null;
    this.couple = null;
    this.missions = [];
    this.channel = null;
    this.bc = null;
  }

  isSupabase() {
    return this.mode === 'supabase';
  }

  getConfig() {
    return readConfig();
  }

  async init() {
    if (this.mode === 'supabase') {
      try {
        const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
        this.sb = createClient(this.cfg.url, this.cfg.anonKey);
        const { data } = await this.sb.auth.getSession();
        if (data?.session?.user) {
          this.user = {
            id: data.session.user.id,
            email: data.session.user.email
          };
          await this._loadSupabaseCouple();
          if (this.couple) {
            await this.refresh();
            this._subscribeRealtime();
          }
        }
      } catch (e) {
        console.warn('Falha ao iniciar Supabase:', e);
        this.mode = 'local';
      }
    }

    if (this.mode === 'local') {
      this._ensureLocalDb();
      this.bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
      if (this.bc) {
        this.bc.onmessage = async () => {
          if (this.user) {
            await this.refresh();
            this.onUpdate?.('remote');
          }
        };
      }
      window.addEventListener('storage', async (ev) => {
        if (ev.key === LOCAL_DB_KEY && this.user) {
          await this.refresh();
          this.onUpdate?.('remote');
        }
      });
      try {
        const saved = JSON.parse(sessionStorage.getItem(LOCAL_SESSION_KEY) || 'null');
        if (saved?.id) {
          this.user = saved;
          await this.refresh();
        }
      } catch {}
    }
  }

  _ensureLocalDb() {
    let db = null;
    try {
      db = JSON.parse(localStorage.getItem(LOCAL_DB_KEY) || 'null');
    } catch {}
    if (!db || !db.couple) {
      db = {
        couple: {
          id: 'local_couple_1',
          invite_code: 'NOIS26',
          partner_a_id: 'uid_ela',
          partner_b_id: 'uid_ele',
          partner_a_name: 'Ela',
          partner_b_name: 'Ele'
        },
        missions: []
      };
      localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
    }
    return db;
  }

  _saveLocalDb(db) {
    localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
    this.bc?.postMessage({ at: Date.now() });
  }

  async signInLocal(role, name) {
    const db = this._ensureLocalDb();
    const clean = (name || '').trim() || (role === 'ela' ? 'Ela' : 'Ele');
    if (role === 'ela') {
      db.couple.partner_a_name = clean;
      this.user = { id: 'uid_ela', email: 'ela@local', role: 'ela' };
    } else {
      db.couple.partner_b_name = clean;
      this.user = { id: 'uid_ele', email: 'ele@local', role: 'ele' };
    }
    this._saveLocalDb(db);
    sessionStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(this.user));
    this.couple = db.couple;
    await this.refresh();
    this.onUpdate?.('auth');
    return { ok: true };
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
    const code = genCode();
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
    if (!this.user || !this.couple) return 'ela';
    return this.couple.partner_a_id === this.user.id ? 'ela' : 'ele';
  }

  getHerName() {
    return this.couple?.partner_a_name || 'Ela';
  }

  getHisName() {
    return this.couple?.partner_b_name || 'Ele';
  }

  async updateNames(herName, hisName) {
    if (this.mode === 'supabase' && this.sb && this.couple) {
      const { data, error } = await this.sb
        .from('couples')
        .update({
          partner_a_name: (herName || 'Ela').trim(),
          partner_b_name: (hisName || 'Ele').trim()
        })
        .eq('id', this.couple.id)
        .select()
        .single();
      if (!error && data) this.couple = data;
    } else {
      const db = this._ensureLocalDb();
      db.couple.partner_a_name = (herName || 'Ela').trim();
      db.couple.partner_b_name = (hisName || 'Ele').trim();
      this.couple = db.couple;
      this._saveLocalDb(db);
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
      const db = this._ensureLocalDb();
      this.couple = db.couple;
      this.missions = (db.missions || []).map((m) => ({
        ...m,
        proof_photo_url: m.proof_photo_path || ''
      }));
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
      const db = this._ensureLocalDb();
      db.missions.unshift({
        id: genId(),
        couple_id: db.couple.id,
        created_by: this.user.id,
        title: cleanTitle,
        details: (details || '').trim(),
        due_date: dueDate || null,
        status: 'nova',
        proof_photo_path: '',
        proof_note: '',
        created_at: new Date().toISOString(),
        accepted_at: null,
        submitted_at: null,
        completed_at: null
      });
      this._saveLocalDb(db);
      await this.refresh();
    }
    this.onUpdate?.('created');
    return { ok: true };
  }

  async acceptMission(id) {
    const patch = { status: 'aceita', accepted_at: new Date().toISOString() };
    await this._updateMission(id, patch);
    this.onUpdate?.('local');
  }

  async submitMission(id, { file, note }) {
    let photoPath = '';
    if (file) {
      const { blob, dataUrl } = await compressImageFile(file);
      if (this.mode === 'supabase' && this.sb && this.couple) {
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
      const db = this._ensureLocalDb();
      const idx = db.missions.findIndex((m) => m.id === id);
      if (idx >= 0) {
        db.missions[idx] = { ...db.missions[idx], ...patch };
        this._saveLocalDb(db);
      }
      await this.refresh();
    }
  }

  async signOut() {
    if (this.mode === 'supabase' && this.sb) {
      await this.sb.auth.signOut();
      if (this.channel) this.sb.removeChannel(this.channel);
    } else {
      sessionStorage.removeItem(LOCAL_SESSION_KEY);
    }
    this.user = null;
    this.couple = null;
    this.missions = [];
    this.onUpdate?.('auth');
  }
}
