/* Kho dữ liệu của trang: đọc và ghi qua /api, tự cập nhật khi máy khác sửa.
   app.js dùng window.s7: use('db'), use('downloads'), role, me, login, logout, replace, self, team, codes, files. */
{
let st = {}, rev = -1, role = 'view', me = null, loaded = false, queue = Promise.resolve();
const listeners = new Set();
const s7 = window.s7 = { role: () => role, me: () => me, problem: '' };
const snap = c => {
  const docs = Object.keys(st).filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map(k => ({ id: k.slice(c.length + 1), data: () => st[k] }));
  return { docs, empty: !docs.length, metadata: { fromCache: false } };
};
const tell = () => { for (const l of [...listeners]) l.next(snap(l.c)); };
const call = async (route, body) => {
  let r, d;
  try {
    r = await fetch('/api/' + route, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    d = await r.json();
  } catch { throw { code: 'unavailable', message: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.' }; }
  if (!r.ok) throw { code: d.code || 'unavailable', message: d.message || '' };
  return d;
};
const load = async force => {
  const d = await call(`data?rev=${force ? -1 : rev}&role=${role}`);
  s7.problem = '';
  if ('team' in d && d.team !== s7.team.has) { s7.team.has = d.team; if (loaded) s7.onrole?.(); }
  if (d.same || (!force && d.role === role && d.rev < rev)) return;
  const changed = role !== d.role || me !== (d.me || null); st = d.docs; rev = d.rev; role = d.role; me = d.me || null; loaded = true; tell();
  if (changed) s7.onrole?.();
};
// Lệnh ghi chạy lần lượt để thứ tự trên máy chủ đúng như thứ tự bấm.
const send = (body, route = 'write') => { const p = queue.then(async () => {
  let d;
  try { d = await call(route, body); } catch (e) { if (e.code === 'signed_out') load(true).catch(() => {}); throw e; }
  if (d.rev !== rev + 1) return load(true);
  rev = d.rev; const n = { ...st }; if (d.data) n[d.path] = d.data; else delete n[d.path]; st = n; tell();
}); queue = p.catch(() => {}); return p; };
const db = {
  collection: c => ({
    limit() { return this; },
    get: async () => snap(c),
    onSnapshot(next, error) { const l = { c, next, error }; listeners.add(l); if (loaded) setTimeout(() => listeners.has(l) && next(snap(c))); return () => listeners.delete(l); },
  }),
  doc: path => ({ set: data => send({ op: 'set', path, data }), update: data => send({ op: 'update', path, data }), delete: () => send({ op: 'delete', path }) }),
};
const downloads = { save: async ({ filename, data }) => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
} };
s7.use = async name => ({ db, downloads })[name] || null;
s7.login = async (password, id = null) => { await call('login', { password, id }); await load(true); };
s7.logout = async () => { await call('logout', {}); await load(true); };
// Phần cầu thủ tự nhập; máy chủ chỉ nhận mục của chính người đó.
s7.self = (path, data) => send({ path, data }, 'self');
// Mật khẩu chung của cầu thủ: {} để xem, { pw } để đổi. team.has: đã đặt chưa.
s7.team = async body => { const d = await call('team', body); s7.team.has = !!d.pw; return d; };
s7.team.has = true;
s7.codes = async body => (await call('codes', body)).codes;
// Tệp điều lệ gửi từng phần; thông tin tệp do app.js ghi vào settings/rules sau khi gửi đủ.
s7.files = {
  url: f => '/api/file/' + f.id,
  drop: id => call('file-drop', { id }).catch(() => {}),
  put: async (file, on) => {
    const id = [...crypto.getRandomValues(new Uint8Array(24))].map(x => (x % 36).toString(36)).join(''), size = 900000, n = Math.ceil(file.size / size);
    try {
      for (let i = 0; i < n; i++) {
        const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(file.slice(i * size, (i + 1) * size)); });
        await call('file-part', { id, n: i, data }); on?.(Math.round((i + 1) / n * 100));
      }
    } catch (e) { s7.files.drop(id); throw e; }
    return { id, n, name: file.name.slice(0, 120), type: file.type, size: file.size };
  },
};
s7.replace = async docs => { await queue; await call('replace', { docs }); await load(true); };
const poll = async () => {
  if (document.hidden) return;
  try { await queue; await load(); } catch (e) { s7.problem = e.message; if (!loaded) for (const l of [...listeners]) l.error?.(e); }
};
// Link riêng của cầu thủ có dạng #ma=MÃ. Phần sau dấu # không gửi lên máy chủ; mã được bỏ khỏi thanh địa chỉ ngay.
const link = async () => {
  const m = location.hash.match(/^#ma=(\w{6})$/);
  if (!m) return;
  history.replaceState(null, '', location.pathname);
  try { await load(); if (role === 'admin') return s7.onlink?.('Bạn đang đăng nhập quản lí. Mở link này bằng máy của cầu thủ.'); await s7.login(m[1]); s7.onlink?.(); }
  catch (e) { s7.onlink?.(e.message || 'Chưa mở được link. Thử lại sau.'); }
};
addEventListener('hashchange', link); link();
poll(); setInterval(poll, 20000); document.addEventListener('visibilitychange', poll);
}
