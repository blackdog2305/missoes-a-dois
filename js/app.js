import { MissionStore, saveSupabaseConfig, clearSupabaseConfig, generateCoupleCode, formatCode } from './store.js';
import { soundFx } from './sound-fx.js';
import { icons, crestEmblemSvg, missionCompleteStampSvg, impactBannerIconSvg } from './illustrations.js';
import { giantHeartSvg, launchHeartCelebration } from './heart-fx.js';

const el = (id) => document.getElementById(id);

let currentTab = 'active';
let authMode = 'login';
let roomTab = 'create';
let generatedCode = generateCoupleCode();
let activeProofMissionId = null;
let selectedProofFile = null;
let impactMissionId = null;
let seenNewIds = new Set();
let seenCompletedIds = new Set();
let initialLoadDone = false;
let toastTimer = null;
let stopHeartFx = null;

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  el('toast').textContent = msg;
  el('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el('toast').hidden = true), 2600);
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    showToast('Copie manualmente o código exibido.');
  }
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const store = new MissionStore(
  (reason) => renderAll(reason),
  (connected, total) => {
    const dot = el('syncDot');
    const sub = el('barSub');
    if (!store.isRelay() || !store.user) return;
    dot.classList.toggle('live', connected > 0);
    sub.textContent = connected > 0
      ? `Online · ${connected}/${total} servidores`
      : 'Reconectando...';
  }
);

function mountStaticIcons() {
  el('authEmblem').innerHTML = crestEmblemSvg();
  el('navIconActive').innerHTML = icons.target;
  el('navIconNew').innerHTML = icons.plus;
  el('navIconHistory').innerHTML = icons.archive;
  el('navIconCouple').innerHTML = icons.couple;
  el('photoIcon').innerHTML = icons.camera;
  el('impactIcon').innerHTML = impactBannerIconSvg();
  el('completeStamp').innerHTML = missionCompleteStampSvg();
  el('giantHeartStage').innerHTML = giantHeartSvg();
  el('generatedCodeText').textContent = generatedCode;
  updateSoundIcon();
}

function updateSoundIcon() {
  el('btnToggleSound').innerHTML = soundFx.enabled ? icons.soundOn : icons.soundOff;
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  el('viewActive').classList.toggle('active', tab === 'active');
  el('viewNew').classList.toggle('active', tab === 'new');
  el('viewHistory').classList.toggle('active', tab === 'history');
  el('viewCouple').classList.toggle('active', tab === 'couple');
}

function switchRoomTab(mode) {
  roomTab = mode;
  document.querySelectorAll('[data-room-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.roomTab === mode);
  });
  el('relayCreateForm').hidden = mode !== 'create';
  el('relayJoinForm').hidden = mode !== 'join';
  el('authError').hidden = true;
}

function herPhrase() {
  return `${store.getHerName()} vai gostar se você fizer isso`;
}

function renderAuth() {
  const isSb = store.isSupabase();
  const loggedIn = Boolean(store.user);
  const needsRoom = isSb && loggedIn && !store.couple;

  el('authModeBanner').classList.toggle('live', true);
  el('authModeBanner').textContent = isSb
    ? 'Supabase conectado — sincronização real entre os 2 celulares'
    : 'Sincronização criptografada ponta a ponta · pronta para 2 celulares';

  el('relayAuthWrap').hidden = isSb;
  el('supabaseAuthForm').hidden = !isSb || loggedIn;
  el('supabaseRoomBox').hidden = !needsRoom;
  el('btnOpenSupabaseFromAuth').hidden = isSb;
  el('generatedCodeText').textContent = generatedCode;
}

function checkIncomingOverlays(reason) {
  if (!store.user || !store.couple) return;
  const role = store.getRole();

  // Nova missão -> impacto e som para ele
  if (role === 'ele') {
    const incoming = store.missions.find((m) => m.status === 'nova' && !seenNewIds.has(m.id));
    if (incoming) {
      seenNewIds.add(incoming.id);
      impactMissionId = incoming.id;
      el('impactPhrase').textContent = herPhrase();
      el('impactTitle').textContent = incoming.title;
      el('impactDetails').textContent = incoming.details || '';
      if (incoming.due_date) {
        el('impactDue').textContent = `Prazo: ${fmtDate(incoming.due_date)}`;
        el('impactDue').hidden = false;
      } else {
        el('impactDue').hidden = true;
      }
      el('impactOverlay').hidden = false;
      soundFx.playNewMissionImpact();
    }
  }

  // Missão confirmada -> coração gigante + explosão de coraçõezinhos + "MISSÃO CUMPRIDA"
  if (reason === 'confirmed' || (initialLoadDone && reason === 'remote')) {
    const finished = store.missions.find((m) => m.status === 'concluida' && !seenCompletedIds.has(m.id));
    if (finished) {
      seenCompletedIds.add(finished.id);
      openCompleteOverlay(finished);
    }
  }

  if (!initialLoadDone && (reason === 'init' || reason === 'auth')) {
    store.missions.filter((m) => m.status === 'concluida').forEach((m) => seenCompletedIds.add(m.id));
    initialLoadDone = true;
  }
}

function triggerHeartExplosion() {
  stopHeartFx?.();
  soundFx.playMissionComplete();
  stopHeartFx = launchHeartCelebration(
    el('heartBurstCanvas'),
    el('giantHeartStage'),
    el('completeCard')
  );
}

function openCompleteOverlay(mission) {
  el('completeTitle').textContent = mission.title;
  if (mission.proof_photo_url) {
    el('completePhoto').src = mission.proof_photo_url;
    el('completePhoto').hidden = false;
  } else {
    el('completePhoto').hidden = true;
  }
  el('completeOverlay').hidden = false;
  triggerHeartExplosion();
}

function renderActiveMissions() {
  const role = store.getRole();
  const active = store.missions.filter((m) => m.status !== 'concluida');
  const pendingReview = active.filter((m) => m.status === 'aguardando_confirmacao').length;

  el('heroKicker').textContent = role === 'ela'
    ? `CRIADO POR ${store.getHerName().toUpperCase()}`
    : `${store.getHisName().toUpperCase()} · MISSÕES ATIVAS`;

  el('heroHeadline').textContent = active.length === 0
    ? 'Tudo tranquilo por aqui'
    : pendingReview > 0 && role === 'ela'
      ? `${pendingReview} para você confirmar`
      : `${active.length} ${active.length === 1 ? 'missão ativa' : 'missões ativas'}`;

  const wrap = el('activeList');
  if (!active.length) {
    wrap.innerHTML = `<div class="empty-state">${
      role === 'ela'
        ? 'Nenhuma missão aberta. Toque em <strong>Nova</strong> para mandar a primeira.'
        : 'Nenhuma missão pendente no momento.'
    }</div>`;
    return;
  }

  const statusLabels = {
    nova: 'Nova',
    aceita: 'Aceita',
    aguardando_confirmacao: 'Aguardando confirmação'
  };

  wrap.innerHTML = active
    .map((m) => {
      const proofHtml = m.proof_photo_url || m.proof_note
        ? `<div class="dossier-proof">
             ${m.proof_photo_url ? `<img src="${esc(m.proof_photo_url)}" alt="Foto de prova" data-zoom="${esc(m.proof_photo_url)}" />` : ''}
             <p>${m.proof_note ? esc(m.proof_note) : 'Foto anexada como prova.'}</p>
           </div>`
        : '';

      let actions = '';
      if (role === 'ele') {
        if (m.status === 'nova') {
          actions = `<button type="button" class="btn-primary full" data-act="accept" data-id="${m.id}">Aceitar missão</button>`;
        } else if (m.status === 'aceita') {
          actions = `<button type="button" class="btn-secondary full" data-act="open-proof" data-id="${m.id}">Marcar como concluída</button>`;
        } else {
          actions = `<span class="small-note">Enviada. Aguardando ${esc(store.getHerName())} confirmar.</span>`;
        }
      } else {
        if (m.status === 'aguardando_confirmacao') {
          actions = `<div class="btn-row">
            <button type="button" class="btn-ghost" data-act="adjust" data-id="${m.id}">Pedir ajuste</button>
            <button type="button" class="btn-primary" data-act="confirm" data-id="${m.id}">Confirmar missão</button>
          </div>`;
        } else {
          actions = `<span class="small-note">Enviada para ${esc(store.getHisName())}.</span>`;
        }
      }

      return `<article class="dossier state-${m.status}">
        <div class="dossier-head">
          <span class="stamp ${m.status}">${statusLabels[m.status] || m.status}</span>
          ${m.due_date ? `<span class="due-tag">${icons.clock} ${fmtDate(m.due_date)}</span>` : ''}
        </div>
        ${role === 'ele' ? `<p class="dossier-phrase">${esc(herPhrase())}</p>` : ''}
        <h3>${esc(m.title)}</h3>
        ${m.details ? `<p class="dossier-details">${esc(m.details)}</p>` : ''}
        ${proofHtml}
        ${actions}
      </article>`;
    })
    .join('');
}

function renderHistory() {
  const done = store.missions.filter((m) => m.status === 'concluida');
  el('historyCount').textContent = `${done.length} ${done.length === 1 ? 'missão concluída' : 'missões concluídas'}`;
  const wrap = el('historyList');
  if (!done.length) {
    wrap.innerHTML = '<div class="empty-state">As missões confirmadas aparecem aqui.</div>';
    return;
  }
  wrap.innerHTML = done
    .map(
      (m) => `<article class="hist-item">
        ${
          m.proof_photo_url
            ? `<img src="${esc(m.proof_photo_url)}" alt="${esc(m.title)}" data-zoom="${esc(m.proof_photo_url)}" />`
            : `<div class="hist-placeholder">MISSÃO CUMPRIDA</div>`
        }
        <strong>${esc(m.title)}</strong>
        ${m.proof_note ? `<p>${esc(m.proof_note)}</p>` : m.details ? `<p>${esc(m.details)}</p>` : ''}
        <span class="hist-date">Concluída em ${fmtDate(m.completed_at || m.created_at)}</span>
      </article>`
    )
    .join('');
}

function renderCoupleSettings() {
  const isSb = store.isSupabase();
  el('coupleModeText').textContent = isSb
    ? 'Sincronizado via Supabase (RLS para 2 contas)'
    : 'Sincronizado ponta a ponta (AES-256-GCM) pelo código';
  el('roomCodeVal').textContent = store.couple?.invite_code || '—';
  el('setHerName').value = store.getHerName();
  el('setHisName').value = store.getHisName();
  const cfg = store.getConfig();
  el('cfgSbUrl').value = cfg.url || '';
  el('cfgSbKey').value = cfg.anonKey || '';
}

function renderAll(reason = 'init') {
  const ready = Boolean(store.user && store.couple);
  el('authScreen').hidden = ready;
  el('appScreen').hidden = !ready;

  if (!ready) {
    renderAuth();
    return;
  }

  const isSb = store.isSupabase();
  const role = store.getRole();
  if (isSb) {
    el('syncDot').classList.add('live');
    el('barSub').textContent = 'Supabase ao vivo';
  } else {
    el('syncDot').classList.toggle('live', store.connectedRelays > 0);
    el('barSub').textContent = store.connectedRelays > 0
      ? `Online · ${store.connectedRelays}/4 servidores`
      : 'Conectando...';
  }
  el('btnRoleTag').textContent = role === 'ela'
    ? store.getHerName().toUpperCase()
    : store.getHisName().toUpperCase();
  el('previewPhrase').textContent = `"${herPhrase()}"`;

  renderActiveMissions();
  renderHistory();
  renderCoupleSettings();
  checkIncomingOverlays(reason);
}

function bindEvents() {
  // Tabs da tela de código
  document.querySelectorAll('[data-room-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchRoomTab(btn.dataset.roomTab));
  });

  el('btnRegenCode').addEventListener('click', () => {
    generatedCode = generateCoupleCode();
    el('generatedCodeText').textContent = generatedCode;
    soundFx.playClick();
  });

  el('btnCopyCreateLink').addEventListener('click', () => {
    const base = `${location.origin}${location.pathname}`;
    copyText(`${base}?sala=${encodeURIComponent(generatedCode)}`, 'Link de convite copiado!');
  });

  el('joinCodeInput').addEventListener('input', (e) => {
    e.target.value = formatCode(e.target.value);
  });

  el('relayCreateForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    el('authError').hidden = true;
    const role = document.querySelector('input[name="createRole"]:checked')?.value || 'ela';
    const name = el('createNameInput').value.trim();
    const res = await store.createRelayRoom(role, name, generatedCode);
    if (!res.ok) {
      el('authError').textContent = res.error;
      el('authError').hidden = false;
      return;
    }
    showToast(`Sala criada: ${res.code}`);
    switchTab(role === 'ela' ? 'new' : 'active');
  });

  el('relayJoinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    el('authError').hidden = true;
    const btn = el('btnJoinSubmit');
    btn.disabled = true;
    btn.textContent = 'Conectando...';
    const role = document.querySelector('input[name="joinRole"]:checked')?.value || 'ele';
    const res = await store.joinRelayRoom(el('joinCodeInput').value, role, el('joinNameInput').value);
    btn.disabled = false;
    btn.textContent = 'Entrar na sala';
    if (!res.ok) {
      el('authError').textContent = res.error;
      el('authError').hidden = false;
      return;
    }
    showToast(`Entrou na sala ${res.code}`);
    switchTab('active');
  });

  // Supabase auth tabs
  document.querySelectorAll('.seg-tab[data-auth-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      authMode = btn.dataset.authMode;
      document.querySelectorAll('.seg-tab[data-auth-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      el('btnSbAuth').textContent = authMode === 'signup' ? 'Criar conta' : 'Entrar';
    });
  });

  el('supabaseAuthForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    el('authError').hidden = true;
    const res = await store.signInSupabase(el('sbEmail').value, el('sbPass').value, authMode === 'signup');
    if (!res.ok) {
      el('authError').textContent = res.error;
      el('authError').hidden = false;
    }
  });

  el('btnCreateRoom').addEventListener('click', async () => {
    const res = await store.createCoupleRoom(el('sbDisplayName').value);
    if (!res.ok) {
      el('authError').textContent = res.error || 'Erro ao criar sala';
      el('authError').hidden = false;
    }
  });

  el('btnJoinRoom').addEventListener('click', async () => {
    const res = await store.joinCoupleRoom(el('sbInviteCode').value, el('sbDisplayName').value);
    if (!res.ok) {
      el('authError').textContent = res.error || 'Erro ao entrar na sala';
      el('authError').hidden = false;
    }
  });

  // Navegação inferior
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      soundFx.playClick();
      switchTab(btn.dataset.tab);
    });
  });

  el('btnToggleSound').addEventListener('click', () => {
    soundFx.enabled = !soundFx.enabled;
    updateSoundIcon();
    showToast(soundFx.enabled ? 'Sons ativados' : 'Sons silenciados');
  });

  el('btnRoleTag').addEventListener('click', () => switchTab('couple'));

  // Criar missão
  el('newMissionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await store.createMission({
      title: el('mTitle').value,
      details: el('mDetails').value,
      dueDate: el('mDueDate').value
    });
    if (!res.ok) return showToast(res.error);
    el('newMissionForm').reset();
    soundFx.playClick();
    showToast('Missão enviada!');
    switchTab('active');
  });

  // Ações nas missões
  document.body.addEventListener('click', async (e) => {
    const zoomEl = e.target.closest('[data-zoom]');
    if (zoomEl) {
      el('zoomImg').src = zoomEl.dataset.zoom;
      el('photoZoomModal').hidden = false;
      return;
    }
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const id = btn.dataset.id;
    if (act === 'accept') {
      soundFx.playClick();
      await store.acceptMission(id);
      showToast('Missão aceita!');
    } else if (act === 'open-proof') {
      activeProofMissionId = id;
      selectedProofFile = null;
      el('proofFile').value = '';
      el('proofNote').value = '';
      el('proofPreview').hidden = true;
      el('photoLabel').textContent = 'Escolher foto ou abrir câmera';
      el('proofModal').hidden = false;
    } else if (act === 'adjust') {
      await store.requestAdjustment(id);
      showToast('Voltou para aceita');
    } else if (act === 'confirm') {
      await store.confirmMission(id);
    }
  });

  // Modal de prova
  el('proofFile').addEventListener('change', () => {
    const f = el('proofFile').files?.[0];
    if (!f) return;
    selectedProofFile = f;
    el('photoLabel').textContent = f.name;
    const reader = new FileReader();
    reader.onload = () => {
      el('proofPreview').src = reader.result;
      el('proofPreview').hidden = false;
    };
    reader.readAsDataURL(f);
  });

  el('btnCancelProof').addEventListener('click', () => (el('proofModal').hidden = true));
  el('btnSubmitProof').addEventListener('click', async () => {
    if (!activeProofMissionId) return;
    const res = await store.submitMission(activeProofMissionId, {
      file: selectedProofFile,
      note: el('proofNote').value
    });
    if (!res.ok) return showToast(res.error);
    el('proofModal').hidden = true;
    activeProofMissionId = null;
    soundFx.playClick();
    showToast('Enviada para confirmação!');
  });

  // Overlays
  el('btnImpactClose').addEventListener('click', () => (el('impactOverlay').hidden = true));
  el('btnImpactAccept').addEventListener('click', async () => {
    el('impactOverlay').hidden = true;
    if (impactMissionId) {
      soundFx.playClick();
      await store.acceptMission(impactMissionId);
      showToast('Missão aceita!');
    }
  });
  el('btnReplayHearts').addEventListener('click', () => triggerHeartExplosion());
  el('btnCompleteOk').addEventListener('click', () => {
    stopHeartFx?.();
    stopHeartFx = null;
    el('completeOverlay').hidden = true;
    switchTab('history');
  });
  el('btnCloseZoom').addEventListener('click', () => (el('photoZoomModal').hidden = true));

  // Compartilhar código e link de convite
  el('btnCopyRoomCode').addEventListener('click', () => {
    copyText(store.couple?.invite_code || '', 'Código copiado!');
  });
  el('btnCopyInviteLink').addEventListener('click', () => {
    copyText(store.getInviteUrl(), 'Link de convite copiado!');
  });

  el('btnSaveNames').addEventListener('click', async () => {
    await store.updateNames(el('setHerName').value, el('setHisName').value);
    showToast('Nomes atualizados');
  });

  el('btnSaveSb').addEventListener('click', () => {
    saveSupabaseConfig(el('cfgSbUrl').value, el('cfgSbKey').value);
    location.reload();
  });

  el('btnClearSb').addEventListener('click', () => {
    clearSupabaseConfig();
    location.reload();
  });

  el('btnOpenSupabaseFromAuth').addEventListener('click', () => (el('sbSetupModal').hidden = false));
  el('btnCloseSbModal').addEventListener('click', () => (el('sbSetupModal').hidden = true));
  el('btnSaveSbModal').addEventListener('click', () => {
    saveSupabaseConfig(el('modalSbUrl').value, el('modalSbKey').value);
    location.reload();
  });

  el('btnLogout').addEventListener('click', async () => {
    stopHeartFx?.();
    await store.signOut();
    initialLoadDone = false;
    seenNewIds.clear();
    seenCompletedIds.clear();
  });
}

async function main() {
  mountStaticIcons();
  bindEvents();

  // Auto-preenche código se o link veio com ?sala=XXXX
  const params = new URLSearchParams(location.search);
  const urlCode = params.get('sala');
  if (urlCode) {
    el('joinCodeInput').value = formatCode(urlCode);
    switchRoomTab('join');
  }

  await store.init();
  renderAll('init');

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

main();
