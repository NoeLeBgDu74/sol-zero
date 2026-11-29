// En ligne à 2 (PeerJS, pair à pair) : le créateur est l'hôte (autorité), l'invité rejoint avec un code de 4 lettres.
const ID_PREFIX = 'solzero-v1-';
const ICE = { iceServers: [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:global.stun.twilio.com:3478' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
] };
const genCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.random() * 32 | 0]).join('');

export class Net {
  constructor() { this.peer = null; this.conn = null; this.host = false; this.code = null; this.handlers = {}; this.ping = 0; this.queue = []; }
  get available() { return !!window.Peer; }
  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); }
  off() { this.handlers = {}; }
  emit(ev, d) { (this.handlers[ev] || []).forEach(f => { try { f(d); } catch (e) { console.error(e); } }); }
  hostGame() {
    if (!this.available) return Promise.reject(new Error('PeerJS indisponible'));
    this.leave(); this.host = true; this.code = genCode();
    return new Promise((res, rej) => {
      this.peer = new Peer(ID_PREFIX + this.code, { debug: 0, config: ICE });
      this.peer.on('open', () => res(this.code));
      this.peer.on('connection', c => {
        if (this.conn && this.conn.open) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 300); }); return; }
        this.attach(c);
      });
      this.peer.on('error', e => { if (e.type === 'unavailable-id') { this.peer.destroy(); this.hostGame().then(res, rej); } else { this.emit('error', 'Réseau : ' + (e.type || 'erreur')); rej(e); } });
    });
  }
  joinGame(code) {
    if (!this.available) return Promise.reject(new Error('PeerJS indisponible'));
    this.leave(); this.host = false; this.code = code.toUpperCase().trim();
    return new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error('partie introuvable')), 12000);
      this.peer = new Peer({ debug: 0, config: ICE });
      this.peer.on('open', () => {
        const c = this.peer.connect(ID_PREFIX + this.code, { reliable: true, serialization: 'json' });
        this.attach(c, () => { clearTimeout(to); res(); });
      });
      this.peer.on('error', e => { clearTimeout(to); rej(new Error(e.type === 'peer-unavailable' ? 'partie introuvable, vérifie le code' : (e.type || 'erreur'))); });
    });
  }
  attach(c, onOpen) {
    this.conn = c;
    c.on('open', () => {
      this.emit('connected');
      onOpen?.();
      clearInterval(this.pingIv); this.pingIv = setInterval(() => this.send({ t: 'ping', ts: performance.now() }), 1500);
    });
    c.on('data', m => {
      if (!m || !m.t) return;
      if (m.t === 'ping') { this.send({ t: 'pong', ts: m.ts }); return; }
      if (m.t === 'pong') { this.ping = Math.round(performance.now() - m.ts); return; }
      if (m.t === 'full') { this.emit('error', 'Partie déjà pleine'); return; }
      this.emit('msg', m);
    });
    c.on('close', () => { this.emit('closed'); this.conn = null; });
    c.on('error', () => { this.emit('closed'); });
  }
  send(m) { if (this.conn && this.conn.open) { try { this.conn.send(m); } catch (e) { } } }
  leave() { clearInterval(this.pingIv); try { this.conn?.close(); } catch (e) { } try { this.peer?.destroy(); } catch (e) { } this.conn = null; this.peer = null; }
}
