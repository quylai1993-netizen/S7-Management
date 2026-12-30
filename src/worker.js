/* Máy chủ của S7 Management, chạy trên Cloudflare Workers. Tệp trong public/ do Cloudflare tự trả, ở đây chỉ xử lí /api/*.
   Cần: D1 tên biến DB (khai báo trong wrangler.jsonc), và secret ADMIN_PASSWORD từ 12 kí tự (đặt trong Cloudflare).
   Ai có link cũng xem được bản đã lược bỏ; chỉ người có mật khẩu quản lí mới thấy đủ và sửa được.
   Cầu thủ đăng nhập bằng tên mình và mật khẩu chung của đội (hoặc mã riêng): thấy bản lược bỏ, chỉ ghi được điểm danh, thể trạng,
   phong độ, điểm tự chấm của chính mình. Mật khẩu chung do quản lí đặt trong Cài đặt, nằm trong D1, không nằm trong mã. */
const PATH = /^(seasons\/[\w-]{1,64}\/)?(players|matches|periods|tx|settings)\/[\w-]{1,64}$|^seasons\/[\w-]{1,64}$/;
const COOKIE = '__Host-s7', DAYS = 90, MIN_PASSWORD = 12, MAX_DOC = 256 * 1024, MAX_BODY = 20 * 1024 * 1024;
const enc = new TextEncoder();

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex', ...headers },
});
const fail = (status, code, message) => json({ code, message }, status);

/* ---------- dữ liệu cho người xem ---------- */
// Chỉ những trường có tên ở đây mới được gửi cho người chưa đăng nhập. Quỹ (periods, tx) không bao giờ được gửi.
const PUBLIC = {
  players: ['name', 'nick', 'num', 'size', 'img', 'pos', 'pos2', 'cov', 'foot', 'fl', 'fr', 'by', 'ht', 'wt', 'sk', 'skm', 'tr', 'status', 'cap'],
  matches: ['round', 'date', 'time', 'venue', 'kit', 'off', 'status', 'att', 'tt', 'pd', 'self', 'lineup', 'g', 'x', 'st', 'mvp', 'tie', 'ts', 'adj', 'bxh', 'opp', 'gf', 'ga', 'aa', 'vc'],
  settings: ['season', 'league', 'name', 't2', 't3', 'logo', 'lp', 'ls', 'c1', 'c2', 'cg', 'nw', 'np', 'ns', 'c3', 'p1', 'p2', 'p3', 's1', 's2', 's3', 'kit', 'rounds', 'fee', 'yf', 'rf', 'ft', 'hd', 'ht'],
  rules: ['txt', 'file'],
  season: ['title', 'team', 'at', 'closed', 'sum', 'cur'],
};
const pick = (o, keys) => Object.fromEntries(keys.filter(k => k in o).map(k => [k, o[k]]));
// me: mã cầu thủ đã đăng nhập. Kế hoạch trận, nội quy, nhận xét và phiếu bầu chỉ gửi cho người trong đội.
const TEAM_ONLY = ['kh', 'nq'];
const publicDoc = (path, data, me = null) => {
  const parts = path.split('/');
  if (parts.at(-2) === 'settings' && TEAM_ONLY.includes(parts.at(-1))) return me ? data : null;
  const allowed = parts[0] === 'seasons' && parts.length === 2 ? PUBLIC.season : parts.at(-2) === 'settings' && parts.at(-1) === 'rules' ? PUBLIC.rules : PUBLIC[parts.at(-2)];
  if (!allowed) return null;
  const out = pick(data, allowed);
  // Tệp điều lệ chỉ hiện cho người xem khi quản lí đã mở.
  if (allowed === PUBLIC.rules && !out.file?.open) delete out.file;
  if (me && allowed === PUBLIC.matches) {
    if (data.rv) out.rv = data.rv;
    const votes = Object.values(data.vote || {}).filter(Boolean);
    out.vn = votes.length;
    if (data.vote?.[me]) out.vote = { [me]: data.vote[me] };
    // Số phiếu từng người chỉ gửi sau khi đội trưởng chốt, để không ai bầu theo.
    if (data.vc) { out.vt = {}; for (const v of votes) out.vt[v] = (out.vt[v] || 0) + 1; }
  }
  return out;
};

/* ---------- đăng nhập ---------- */
const hmacKey = secret => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = s => new Uint8Array((s.match(/../g) || []).map(x => parseInt(x, 16)));
const passwordOk = async (given, real) => {
  const key = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  return crypto.subtle.verify('HMAC', key, await crypto.subtle.sign('HMAC', key, enc.encode(real)), enc.encode(given));
};
// Đổi ADMIN_PASSWORD là mọi phiên đăng nhập cũ hết hiệu lực.
// Quản lí có thể đăng nhập kèm tên cầu thủ (đội trưởng, đội phó); tên nằm trong phần được kí.
const makeToken = async (secret, id) => {
  const text = Date.now() + DAYS * 864e5 + (id ? '.a.' + id : '');
  return text + '.' + hex(await crypto.subtle.sign('HMAC', await hmacKey('s7-session:' + secret), enc.encode(text)));
};
const isAdmin = async (request, secret) => {
  if (!secret || secret.length < MIN_PASSWORD) return false;
  const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)__Host-s7=(\d{13})(\.a\.([\w-]{1,64}))?\.([0-9a-f]{64})(?:;|$)/);
  if (!m || +m[1] < Date.now()) return false;
  return await crypto.subtle.verify('HMAC', await hmacKey('s7-session:' + secret), unhex(m[4]), enc.encode(m[1] + (m[2] || ''))) && { id: m[3] || null };
};
// Mã cầu thủ nằm ở bảng riêng, không nằm trong dữ liệu trang hay tệp sao lưu. Đổi mã là phiên cũ của người đó hết hiệu lực.
const CODE = /^[A-HJ-NP-Z2-9]{6}$/, LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', ID = /^[\w-]{1,64}$/;
const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map(n => LETTERS[n % 32]).join('');
const playerKey = secret => hmacKey('s7-player:' + secret);
const playerToken = async (secret, id, code) => {
  const exp = String(Date.now() + DAYS * 864e5);
  return `${exp}.${id}.${hex(await crypto.subtle.sign('HMAC', await playerKey(secret), enc.encode(`${exp}|${id}|${code}`)))}`;
};
const playerOf = async (request, secret, db) => {
  if (!secret || secret.length < MIN_PASSWORD) return null;
  const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)__Host-s7=(\d{13})\.([\w-]{1,64})\.([0-9a-f]{64})(?:;|$)/);
  if (!m || +m[1] < Date.now()) return null;
  const row = await db.prepare('SELECT code FROM codes WHERE id = ?').bind(m[2]).first(), team = await teamPw(db), key = await playerKey(secret);
  for (const k of [row?.code, team && 'team:' + team]) if (k && await crypto.subtle.verify('HMAC', key, unhex(m[3]), enc.encode(`${m[1]}|${m[2]}|${k}`))) return m[2];
  return null;
};
// Mật khẩu chung của cầu thủ, không phân biệt hoa thường. Đổi mật khẩu là phiên cũ của cầu thủ hết hiệu lực.
const flat = t => t.normalize('NFC').trim().toLowerCase();
const teamPw = async db => (await db.prepare("SELECT v FROM secrets WHERE k = 'team'").first())?.v || '';
const inTeam = async (db, id) => (await db.prepare("SELECT data FROM docs WHERE path = ?1 OR (path LIKE 'seasons/%' AND substr(path, -length(?1) - 1) = '/' || ?1)").bind('players/' + id).all()).results.some(x => JSON.parse(x.data).status !== 'left');
const cookie = (value, age) => ({ 'Set-Cookie': `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict` });

async function login(request, env, db) {
  const real = env.ADMIN_PASSWORD;
  if (!real) return fail(503, 'no_password', 'Chưa đặt mật khẩu quản lí. Trong Cloudflare, mở Worker, Settings, Variables and Secrets, thêm Secret tên ADMIN_PASSWORD.');
  if (real.length < MIN_PASSWORD) return fail(503, 'weak_password', `ADMIN_PASSWORD cần từ ${MIN_PASSWORD} kí tự. Đặt lại trong Cloudflare.`);
  const { password, id } = await body(request, 4096);
  if (id != null && (typeof id !== 'string' || !ID.test(id))) throw new BadRequest('Tên không hợp lệ.');
  const ip = request.headers.get('CF-Connecting-IP') || 'local', now = Date.now();
  // Ghi lượt thử trước khi kiểm tra, để gửi dồn cùng lúc cũng bị đếm.
  const [, , mine, all] = await db.batch([
    db.prepare('DELETE FROM fails WHERE at < ?').bind(now - 36e5),
    db.prepare('INSERT INTO fails (ip, at) VALUES (?, ?)').bind(ip, now),
    db.prepare('SELECT COUNT(*) AS n FROM fails WHERE ip = ? AND at > ?').bind(ip, now - 9e5),
    db.prepare('SELECT COUNT(*) AS n FROM fails'),
  ]);
  if (mine.results[0].n > 8 || all.results[0].n > 300) return fail(429, 'slow_down', 'Thử sai quá nhiều lần. Đợi 15 phút rồi thử lại.');
  if (typeof password !== 'string') return fail(401, 'wrong_password', 'Mật khẩu hoặc mã không đúng.');
  if (!await passwordOk(password, real)) {
    const team = await teamPw(db);
    if (team && await passwordOk(flat(password), team)) {
      if (!id) return fail(400, 'no_name', 'Chọn tên của bạn rồi đăng nhập lại.');
      if (!await inTeam(db, id)) return fail(403, 'forbidden', 'Người này không có trong danh sách đội.');
      await db.prepare('DELETE FROM fails WHERE ip = ?').bind(ip).run();
      return json({ ok: true }, 200, cookie(await playerToken(real, id, 'team:' + team), DAYS * 86400));
    }
    const code = password.trim().toUpperCase();
    const row = CODE.test(code) && await db.prepare('SELECT id FROM codes WHERE code = ?').bind(code).first();
    if (!row) return fail(401, 'wrong_password', team ? 'Mật khẩu không đúng.' : 'Mật khẩu không đúng, hoặc quản lí chưa đặt mật khẩu cho cầu thủ.');
    await db.prepare('DELETE FROM fails WHERE ip = ?').bind(ip).run();
    return json({ ok: true }, 200, cookie(await playerToken(real, row.id, code), DAYS * 86400));
  }
  await db.prepare('DELETE FROM fails WHERE ip = ?').bind(ip).run();
  return json({ ok: true }, 200, cookie(await makeToken(real, id), DAYS * 86400));
}

/* ---------- dữ liệu ---------- */
const TABLES = [
  'CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, data TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS fails (ip TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS secrets (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
  'DROP TABLE IF EXISTS taps',
  'CREATE TABLE IF NOT EXISTS codes (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE)',
  'CREATE TABLE IF NOT EXISTS files (id TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (id, n))',
  "INSERT OR IGNORE INTO meta (k, v) VALUES ('rev', 0)",
];
let ready;
const setup = db => ready ??= db.batch(TABLES.map(q => db.prepare(q))).catch(e => { ready = null; throw e; });
const bump = db => db.prepare("UPDATE meta SET v = v + 1 WHERE k = 'rev' RETURNING v");
const revOf = result => result.results[0].v;

class BadRequest extends Error {}
async function body(request, max) {
  if (+request.headers.get('Content-Length') > max) throw new BadRequest('Dữ liệu gửi lên quá lớn.');
  const text = await request.text();
  if (text.length > max) throw new BadRequest('Dữ liệu gửi lên quá lớn.');
  let value; try { value = JSON.parse(text); } catch { throw new BadRequest('Dữ liệu gửi lên không đọc được.'); }
  if (!isObject(value)) throw new BadRequest('Dữ liệu gửi lên không đúng dạng.');
  return value;
}
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) { if (k === '__proto__') continue; o[k] = isObject(v) ? merge(isObject(o[k]) ? o[k] : {}, v) : v; } return o; };
const pack = (path, data) => {
  if (typeof path !== 'string' || !PATH.test(path) || !isObject(data)) throw new BadRequest('Mục này không hợp lệ.');
  const text = JSON.stringify(data);
  if (enc.encode(text).length > MAX_DOC) throw new BadRequest('Mục này quá lớn. Chọn ảnh nhỏ hơn.');
  return text;
};

async function read(url, admin, me, db) {
  const role = admin ? 'admin' : me ? 'player' : 'view', team = admin ? { team: !!await teamPw(db) } : {};
  const { v: rev } = await db.prepare("SELECT v FROM meta WHERE k = 'rev'").first();
  if (url.searchParams.get('rev') === String(rev) && url.searchParams.get('role') === role) return json({ rev, role, me, ...team, same: true });
  const [a, b] = await db.batch([db.prepare("SELECT v FROM meta WHERE k = 'rev'"), db.prepare('SELECT path, data FROM docs')]);
  const docs = {};
  for (const { path, data } of b.results) { const x = JSON.parse(data), y = admin ? x : publicDoc(path, x, me); if (y) docs[path] = y; }
  return json({ rev: revOf(a), role, me, ...team, docs });
}

async function write(request, db) {
  const { op, path, data } = await body(request, 2 * MAX_DOC);
  if (typeof path !== 'string' || !PATH.test(path)) throw new BadRequest('Mục này không hợp lệ.');
  if (op === 'delete') {
    const [, r] = await db.batch([db.prepare('DELETE FROM docs WHERE path = ?').bind(path), bump(db)]);
    return json({ rev: revOf(r), path, data: null });
  }
  if (op === 'set') {
    const [, r] = await db.batch([db.prepare('INSERT INTO docs (path, data) VALUES (?, ?) ON CONFLICT (path) DO UPDATE SET data = excluded.data').bind(path, pack(path, data)), bump(db)]);
    return json({ rev: revOf(r), path, data });
  }
  if (op !== 'update' || !isObject(data)) throw new BadRequest('Thao tác không hợp lệ.');
  return patch(db, path, () => data, x => x);
}

// Hai máy cùng sửa một mục: chỉ ghi khi mục chưa đổi từ lúc đọc, nếu đã đổi thì đọc lại.
async function patch(db, path, change, show) {
  for (let i = 0; i < 5; i++) {
    const old = await db.prepare('SELECT data FROM docs WHERE path = ?').bind(path).first();
    if (!old) return fail(404, 'invalid_argument', 'Mục này đã bị xoá.');
    const doc = JSON.parse(old.data), next = merge(doc, change(doc));
    const [w, r] = await db.batch([db.prepare('UPDATE docs SET data = ? WHERE path = ? AND data = ?').bind(pack(path, next), path, old.data), bump(db)]);
    if (w.meta.changes) return json({ rev: revOf(r), path, data: show(next) });
  }
  return fail(409, 'unavailable', 'Mục này đang được sửa ở máy khác. Thử lại.');
}

// Cầu thủ tự nhập phần của mình. Người ghi lấy từ phiên đăng nhập, không lấy từ dữ liệu gửi lên.
const level = v => v === null || Number.isInteger(v) && v >= 1 && v <= 5;
const SELF = {
  att: v => v === null || ['yes', 'maybe', 'no'].includes(v), tt: level, pd: level,
  self: v => v === null || typeof v === 'number' && v >= 1 && v <= 10 && Number.isInteger(v * 2),
  vote: v => v === null || typeof v === 'string' && /^[\w-]{1,64}$/.test(v),
};
// Phần được ghi vào vòng đấu khi cầu thủ id gửi data; sai điều kiện thì báo lỗi.
const selfPatch = (doc, id, data, now) => {
  const keys = Object.keys(data), done = doc.status === 'done';
  if (keys.includes('self') && !(done && doc.st?.[id]?.p)) throw new BadRequest('Chỉ tự chấm được vòng đã chốt mà bạn có đá.');
  if (keys.includes('vote')) {
    if (!done || doc.vc) throw new BadRequest('Vòng này không còn nhận phiếu bầu.');
    if (data.vote !== null && (data.vote === id || !Object.hasOwn(doc.st || {}, data.vote) || !doc.st[data.vote].p)) throw new BadRequest('Chỉ bầu cho đồng đội có đá vòng này.');
  }
  if (keys.some(k => k !== 'self' && k !== 'vote') && (done || doc.off)) throw new BadRequest('Vòng này không còn nhận điểm danh.');
  const out = Object.fromEntries(keys.map(k => [k, { [id]: data[k] }]));
  // Lúc tự báo, để biết ai báo sau hạn chốt.
  if (keys.includes('att')) out.aa = { [id]: now };
  return out;
};
async function self(request, id, admin, db) {
  const { path, data } = await body(request, 4096);
  const m = typeof path === 'string' && path.match(/^((?:seasons\/[\w-]{1,64}\/)?)matches\/[\w-]{1,64}$/), keys = isObject(data) ? Object.keys(data) : [];
  if (!m || !keys.length || !keys.every(k => Object.hasOwn(SELF, k) && SELF[k](data[k]))) throw new BadRequest('Nội dung gửi lên không hợp lệ.');
  const [a, b] = await db.batch([m[1] + 'players/' + id, m[1].slice(0, -1) || 'seasons/s1'].map(p => db.prepare('SELECT data FROM docs WHERE path = ?').bind(p)));
  const player = a.results[0] && JSON.parse(a.results[0].data), season = b.results[0] && JSON.parse(b.results[0].data);
  if (!player || player.status === 'left') return fail(403, 'forbidden', 'Bạn không có trong danh sách đội của mùa này.');
  if (season?.closed) return fail(403, 'forbidden', 'Mùa này đã lưu trữ, chỉ xem.');
  return patch(db, path, doc => selfPatch(doc, id, data, Date.now()), x => admin ? x : publicDoc(path, x, id));
}

// Quản lí xem hoặc đặt mật khẩu chung của cầu thủ.
async function team(request, real, db) {
  const { pw } = await body(request, 4096);
  if (pw === undefined) return json({ pw: await teamPw(db) });
  if (typeof pw !== 'string' || flat(pw).length < 4 || pw.length > 64) throw new BadRequest('Mật khẩu cần từ 4 đến 64 kí tự.');
  if (flat(pw) === flat(real)) throw new BadRequest('Mật khẩu cầu thủ phải khác mật khẩu quản lí.');
  await db.prepare("INSERT INTO secrets (k, v) VALUES ('team', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(flat(pw)).run();
  return json({ pw: flat(pw) });
}

// Quản lí xem mã của từng cầu thủ; ai chưa có thì tạo mới. reset: đổi mã một người.
async function codes(request, db) {
  const { ids, reset } = await body(request, 16384), list = reset === undefined ? ids : [reset];
  if (!Array.isArray(list) || list.length > 100 || !list.every(x => typeof x === 'string' && ID.test(x))) throw new BadRequest('Danh sách không hợp lệ.');
  if (reset !== undefined) await db.prepare('DELETE FROM codes WHERE id = ?').bind(reset).run();
  const get = async () => Object.fromEntries((await db.prepare('SELECT id, code FROM codes').all()).results.filter(x => list.includes(x.id)).map(x => [x.id, x.code]));
  let have = await get();
  // Trùng mã thì bỏ qua và thử lại với mã khác.
  for (let i = 0; i < 5; i++) {
    const need = [...new Set(list)].filter(x => !have[x]);
    if (!need.length) break;
    await db.batch(need.map(x => db.prepare('INSERT OR IGNORE INTO codes (id, code) VALUES (?, ?)').bind(x, newCode())));
    have = await get();
  }
  return json({ codes: have });
}

// Tệp điều lệ: lưu thành nhiều phần base64, mỗi phần 900.000 byte (D1 giới hạn 2 MB một dòng). Thông tin tệp nằm ở settings/rules.
const FILE_ID = /^[a-z0-9]{20,40}$/, PART = 900000, MAX_PARTS = 17, TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
async function filePart(request, db) {
  const { id, n, data } = await body(request, 1.3e6);
  if (typeof id !== 'string' || !FILE_ID.test(id) || !Number.isInteger(n) || n < 0 || n >= MAX_PARTS || typeof data !== 'string' || !data || data.length > PART / 3 * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new BadRequest('Phần tệp không hợp lệ.');
  await db.prepare('INSERT INTO files (id, n, data) VALUES (?, ?, ?) ON CONFLICT (id, n) DO UPDATE SET data = excluded.data').bind(id, n, data).run();
  return json({ ok: true });
}
async function fileDrop(request, db) {
  const { id } = await body(request, 4096);
  if (typeof id !== 'string' || !FILE_ID.test(id)) throw new BadRequest('Tệp không hợp lệ.');
  await db.prepare('DELETE FROM files WHERE id = ?').bind(id).run();
  return json({ ok: true });
}
const unbase64 = t => { if (Uint8Array.fromBase64) return Uint8Array.fromBase64(t); const x = atob(t), o = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) o[i] = x.charCodeAt(i); return o; };
async function fileGet(id, admin, db) {
  const { results } = await db.prepare("SELECT data FROM docs WHERE path = 'settings/rules' OR path LIKE 'seasons/%/settings/rules'").all();
  const f = results.map(x => JSON.parse(x.data).file).find(x => x?.id === id);
  if (!f || !(admin || f.open) || !Object.hasOwn(TYPES, f.type)) return fail(404, 'not_found', 'Không có tệp này, hoặc quản lí chưa mở cho người xem.');
  const { c } = await db.prepare('SELECT COUNT(*) AS c FROM files WHERE id = ?').bind(id).first();
  if (!c || c !== f.n) return fail(404, 'not_found', 'Tệp bị thiếu. Nhờ quản lí tải lại.');
  let n = 0;
  const stream = new ReadableStream({ async pull(ctl) {
    if (n >= c) return ctl.close();
    const row = await db.prepare('SELECT data FROM files WHERE id = ? AND n = ?').bind(id, n++).first();
    if (row) ctl.enqueue(unbase64(row.data)); else ctl.error(new Error('Tệp bị thiếu.'));
  } });
  return new Response(stream, { headers: { 'Content-Type': f.type, 'Content-Disposition': `inline; filename="dieu-le.${TYPES[f.type]}"`, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' } });
}

// Thay toàn bộ dữ liệu trong một giao dịch: hoặc đổi hết, hoặc giữ nguyên.
async function replace(request, db) {
  const { docs } = await body(request, MAX_BODY);
  if (!isObject(docs)) throw new BadRequest('Tệp không đúng dạng.');
  const chunks = [{}]; let size = 0;
  for (const [path, data] of Object.entries(docs)) {
    const text = pack(path, data), n = enc.encode(JSON.stringify(text)).length + path.length + 8;
    if (size + n > 9e5 && size) { chunks.push({}); size = 0; }
    chunks.at(-1)[path] = text; size += n;
  }
  const out = await db.batch([
    db.prepare('DELETE FROM docs'),
    ...chunks.map(c => db.prepare('INSERT INTO docs (path, data) SELECT key, value FROM json_each(?)').bind(JSON.stringify(c))),
    bump(db),
  ]);
  return json({ rev: revOf(out.at(-1)) });
}

async function api(request, env, url) {
  const route = url.pathname.replace(/^\/api\/?|\/$/g, ''), db = env.DB;
  if (!db) return fail(503, 'no_db', 'Chưa nối cơ sở dữ liệu. Kiểm tra database_id trong wrangler.jsonc rồi triển khai lại.');
  try {
    if (request.method === 'GET' && route === 'data') { await setup(db); const admin = await isAdmin(request, env.ADMIN_PASSWORD); return await read(url, admin, admin ? admin.id : await playerOf(request, env.ADMIN_PASSWORD, db), db); }
    if (request.method === 'GET' && FILE_ID.test(route.replace(/^file\//, '')) && route.startsWith('file/')) { await setup(db); return await fileGet(route.slice(5), await isAdmin(request, env.ADMIN_PASSWORD), db); }
    if (request.method !== 'POST') return fail(404, 'not_found', 'Không có mục này.');
    // Chỉ nhận lệnh gửi từ chính trang này.
    if (request.headers.get('Origin') !== url.origin || !/^application\/json\b/.test(request.headers.get('Content-Type') || '')) return fail(403, 'forbidden', 'Yêu cầu bị từ chối.');
    await setup(db);
    if (route === 'login') return await login(request, env, db);
    if (route === 'logout') return json({ ok: true }, 200, cookie('', 0));
    if (route === 'self') {
      const admin = await isAdmin(request, env.ADMIN_PASSWORD), id = admin ? admin.id : await playerOf(request, env.ADMIN_PASSWORD, db);
      return id ? await self(request, id, !!admin, db) : fail(401, 'signed_out', 'Phiên đăng nhập đã hết. Chọn tên và đăng nhập lại.');
    }
    if (!await isAdmin(request, env.ADMIN_PASSWORD)) return fail(401, 'signed_out', 'Bạn cần đăng nhập để sửa.');
    if (route === 'write') return await write(request, db);
    if (route === 'team') return await team(request, env.ADMIN_PASSWORD, db);
    if (route === 'codes') return await codes(request, db);
    if (route === 'file-part') return await filePart(request, db);
    if (route === 'file-drop') return await fileDrop(request, db);
    if (route === 'replace') return await replace(request, db);
    return fail(404, 'not_found', 'Không có mục này.');
  } catch (e) {
    if (e instanceof BadRequest) return fail(400, 'invalid_argument', e.message);
    console.error(e);
    return fail(500, 'unavailable', 'Máy chủ đang bận. Thử lại sau ít phút.');
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    return url.pathname.startsWith('/api/') ? api(request, env, url) : env.ASSETS.fetch(request);
  },
};
