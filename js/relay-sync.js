/**
 * Sincronização criptografada ponta a ponta (AES-256-GCM) entre dois celulares
 * usando relays públicos NIP-78 (kind 30078), sem precisar configurar servidor.
 *
 * Cada missão e os metadados da sala viram eventos substituíveis independentes
 * identificados pelo hash SHA-256 do código do casal.
 */

import { generateSecretKey, getPublicKey, finalizeEvent } from 'https://cdn.jsdelivr.net/npm/nostr-tools@2.10.4/+esm';

export const RELAY_URLS = [
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://nostr.bitcoiner.social'
];

const SK_KEY = 'missoes_device_sk_v1';
const DEV_ID_KEY = 'missoes_device_id_v1';

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}

function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function normalizeCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatCode(raw) {
  const clean = normalizeCode(raw).slice(0, 10);
  if (clean.length <= 4) return clean;
  if (clean.length <= 8) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8)}`;
}

export function getDeviceId() {
  let id = localStorage.getItem(DEV_ID_KEY);
  if (!id) {
    const arr = new Uint8Array(12);
    crypto.getRandomValues(arr);
    id = 'd_' + bytesToHex(arr);
    localStorage.setItem(DEV_ID_KEY, id);
  }
  return id;
}

function getOrCreateSecretKey() {
  const saved = localStorage.getItem(SK_KEY);
  if (saved && saved.length === 64) {
    try {
      return hexToBytes(saved);
    } catch {}
  }
  const sk = generateSecretKey();
  localStorage.setItem(SK_KEY, bytesToHex(sk));
  return sk;
}

async function sha256Hex(text) {
  const enc = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return bytesToHex(new Uint8Array(buf));
}

async function deriveAesKey(cleanCode) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(`missoes-a-dois:${cleanCode}`),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(`missoes-a-dois-e2ee-v1:${cleanCode}`),
      iterations: 100000,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export class RelaySyncClient {
  constructor(rawCode, { onPayload, onStatus } = {}) {
    this.cleanCode = normalizeCode(rawCode);
    this.onPayload = onPayload || (() => {});
    this.onStatus = onStatus || (() => {});
    this.sk = getOrCreateSecretKey();
    this.pk = getPublicKey(this.sk);
    this.roomTag = '';
    this.aesKey = null;
    this.sockets = new Map();
    this.pendingEvents = [];
    this.seenEventIds = new Map();
    this.closed = false;
    this.reconnectTimers = new Map();
    this.eoseWaiters = [];
  }

  get connectedCount() {
    let n = 0;
    for (const ws of this.sockets.values()) {
      if (ws.readyState === WebSocket.OPEN) n += 1;
    }
    return n;
  }

  async connect() {
    this.closed = false;
    this.roomTag = await sha256Hex(`missoes-a-dois-room-v1:${this.cleanCode}`);
    this.aesKey = await deriveAesKey(this.cleanCode);
    RELAY_URLS.forEach((url) => this._openSocket(url));
  }

  _emitStatus() {
    this.onStatus(this.connectedCount, RELAY_URLS.length);
  }

  _openSocket(url) {
    if (this.closed) return;
    let ws;
    try {
      ws = new WebSocket(url);
    } catch {
      this._scheduleReconnect(url);
      return;
    }
    this.sockets.set(url, ws);
    const subId = `m_${this.roomTag.slice(0, 12)}`;

    ws.onopen = () => {
      if (this.closed) {
        try { ws.close(); } catch {}
        return;
      }
      this._emitStatus();
      // Solicita histórico + atualizações em tempo real da sala
      ws.send(JSON.stringify([
        'REQ',
        subId,
        { kinds: [30078], '#t': [this.roomTag], limit: 200 }
      ]));
      // Envia eventos enfileirados antes da conexão abrir
      for (const ev of this.pendingEvents) {
        try { ws.send(JSON.stringify(['EVENT', ev])); } catch {}
      }
    };

    ws.onmessage = async (msg) => {
      let frame;
      try {
        frame = JSON.parse(msg.data);
      } catch {
        return;
      }
      if (!Array.isArray(frame)) return;
      const type = frame[0];
      if (type === 'EVENT' && frame[2]) {
        await this._handleEvent(frame[2]);
      } else if (type === 'EOSE') {
        const waiters = this.eoseWaiters.splice(0);
        waiters.forEach((fn) => fn());
      } else if (type === 'OK' && frame[1]) {
        if (this._okResolvers?.has(frame[1])) {
          const resolve = this._okResolvers.get(frame[1]);
          this._okResolvers.delete(frame[1]);
          resolve(Boolean(frame[2]));
        }
      }
    };

    ws.onerror = () => {
      this._emitStatus();
    };

    ws.onclose = () => {
      this.sockets.delete(url);
      this._emitStatus();
      this._scheduleReconnect(url);
    };
  }

  _scheduleReconnect(url) {
    if (this.closed || this.reconnectTimers.has(url)) return;
    const t = setTimeout(() => {
      this.reconnectTimers.delete(url);
      this._openSocket(url);
    }, 3000);
    this.reconnectTimers.set(url, t);
  }

  async waitInitialSync(timeoutMs = 2400) {
    if (this.closed) return;
    await new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      this.eoseWaiters.push(done);
    });
  }

  async _encryptJson(obj) {
    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);
    const plain = new TextEncoder().encode(JSON.stringify(obj));
    const ctBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.aesKey, plain);
    return JSON.stringify({ iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ctBuf)) });
  }

  async _decryptJson(str) {
    try {
      const { iv, ct } = JSON.parse(str);
      if (!iv || !ct) return null;
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: b64ToBytes(iv) },
        this.aesKey,
        b64ToBytes(ct)
      );
      return JSON.parse(new TextDecoder().decode(plainBuf));
    } catch {
      return null;
    }
  }

  async _handleEvent(ev) {
    if (!ev || ev.kind !== 30078 || !ev.id) return;
    if (this.seenEventIds.has(ev.id)) return;
    this.seenEventIds.set(ev.id, ev.created_at || 0);
    const dTag = (ev.tags || []).find((t) => t[0] === 'd')?.[1] || '';
    const data = await this._decryptJson(ev.content);
    if (!data) return;
    this.onPayload(dTag, data, ev);
  }

  async publish(suffix, payloadObj, timeoutMs = 4500) {
    if (!this.aesKey || !this.roomTag) return false;
    const dTag = `${this.roomTag}:${suffix}`;
    const content = await this._encryptJson(payloadObj);
    const ev = finalizeEvent({
      kind: 30078,
      created_at: Math.floor(Date.now() / 1000),
      tags: [
        ['d', dTag],
        ['t', this.roomTag]
      ],
      content
    }, this.sk);

    this.seenEventIds.set(ev.id, ev.created_at);
    this.pendingEvents.push(ev);
    if (this.pendingEvents.length > 40) this.pendingEvents.shift();

    this._okResolvers = this._okResolvers || new Map();
    const okPromise = new Promise((resolve) => {
      const timer = setTimeout(() => {
        this._okResolvers.delete(ev.id);
        resolve(false);
      }, timeoutMs);
      this._okResolvers.set(ev.id, (accepted) => {
        clearTimeout(timer);
        resolve(accepted);
      });
    });

    let sent = 0;
    for (const ws of this.sockets.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(['EVENT', ev]));
          sent += 1;
        } catch {}
      }
    }

    if (sent === 0) return false;
    return await okPromise;
  }

  close() {
    this.closed = true;
    for (const t of this.reconnectTimers.values()) clearTimeout(t);
    this.reconnectTimers.clear();
    for (const ws of this.sockets.values()) {
      try { ws.close(); } catch {}
    }
    this.sockets.clear();
    this.eoseWaiters = [];
  }
}
