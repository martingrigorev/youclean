import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  attachAuth,
  clearSessionCookie,
  createSession,
  deleteAllUserSessions,
  deleteSession,
  hasAdminAccount,
  hasEnvAdminConfigured,
  hashPassword,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  timingSafeStringEqual,
  validateUsername,
  verifyMutationOrigin,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  db,
  type DbAppSettings,
  type DbCategory,
  type DbLibraryChannel,
  type DbUser,
} from './server/db.ts';
import {
  buildCategorySearchQuery,
  getFilteredLibraryFeed,
  isValidChannelId,
  isValidVideoId,
  resolveChannel,
  sanitizeHttpsUrl,
  searchChannels,
} from './server/youtube.ts';
import {
  getVideoCaptions,
  translateCueBatch,
  translateVideoMeta,
  translateVideoSegment,
} from './server/translator.ts';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '128kb' }));
app.use('/api', verifyMutationOrigin);
app.use('/api', attachAuth);

function getAppSettings() {
  const row = db
    .prepare('SELECT filter_shorts, hide_live, blocked_keywords FROM app_settings WHERE id = 1')
    .get() as DbAppSettings | undefined;
  return {
    filterShorts: row ? row.filter_shorts === 1 : true,
    hideLive: row ? row.hide_live === 1 : true,
    blockedKeywords: row?.blocked_keywords || '',
  };
}

function mapUser(u: Pick<DbUser, 'id' | 'username' | 'role' | 'active' | 'last_ack_at' | 'created_at'>) {
  return {
    id: u.id,
    username: u.username,
    role: u.role === 'admin' ? 'admin' : 'viewer',
    active: u.active === 1,
    lastAckAt: u.last_ack_at || 0,
    createdAt: u.created_at,
  };
}

function mapChannel(c: DbLibraryChannel) {
  return {
    channelId: c.channel_id,
    title: c.title,
    handle: c.handle,
    avatarUrl: sanitizeHttpsUrl(c.avatar_url),
    categoryId: c.category_id,
    categoryName: c.category_name || '',
    enabled: c.enabled === 1,
    createdAt: c.created_at,
  };
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// --- AUTH ROUTES ---
app.get('/api/auth/me', (req: AuthenticatedRequest, res: Response) => {
  const envAdmin = hasEnvAdminConfigured();
  const needsSetup = !envAdmin && !hasAdminAccount();

  if (!req.userId) {
    res.json({ user: null, needsSetup });
    return;
  }

  const user = db
    .prepare('SELECT id, username, role, active, last_ack_at, created_at FROM users WHERE id = ?')
    .get(req.userId) as DbUser | undefined;

  if (!user || user.active !== 1) {
    clearSessionCookie(req, res);
    res.json({ user: null, needsSetup });
    return;
  }

  res.json({
    user: mapUser(user),
    needsSetup: false,
    settings: getAppSettings(),
  });
});

// One-time initial admin claim (automatically locked forever once an admin exists or ADMIN_PASSWORD is set)
app.post('/api/auth/bootstrap-admin', async (req: Request, res: Response) => {
  try {
    if (hasEnvAdminConfigured()) {
      res.status(403).json({ error: 'Администратор задан через переменные окружения' });
      return;
    }
    if (hasAdminAccount()) {
      res.status(403).json({ error: 'Администратор уже создан' });
      return;
    }

    const username = validateUsername(req.body?.username);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username) {
      res.status(400).json({ error: 'Логин: 3–32 символа (буквы, цифры, _ . -)' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Пароль должен быть от 6 до 128 символов' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const now = Date.now();

    const createAdminTx = db.transaction(() => {
      const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
      if (existingAdmin) {
        return null;
      }
      const info = db
        .prepare(
          `INSERT INTO users (username, password_hash, role, active, last_ack_at, created_at)
           VALUES (?, ?, 'admin', 1, 0, ?)`
        )
        .run(username, passwordHash, now);
      return Number(info.lastInsertRowid);
    });

    const userId = createAdminTx();
    if (!userId) {
      res.status(403).json({ error: 'Администратор уже создан' });
      return;
    }

    const { rawToken } = createSession(userId);
    setSessionCookie(req, res, rawToken);

    const created = db
      .prepare('SELECT id, username, role, active, last_ack_at, created_at FROM users WHERE id = ?')
      .get(userId) as DbUser;

    res.status(201).json({
      user: mapUser(created),
      token: rawToken,
      settings: getAppSettings(),
    });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Этот логин уже занят' });
      return;
    }
    console.error('Bootstrap admin error:', err);
    res.status(500).json({ error: 'Не удалось создать администратора' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const username = validateUsername(req.body?.username);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Введите логин и пароль' });
      return;
    }

    // Configured env admin password overrides fallback account for that username
    const envPass = process.env.ADMIN_PASSWORD?.trim();
    const envUser = (process.env.ADMIN_USERNAME?.trim() || 'admin');
    if (envPass && username.toLowerCase() === envUser.toLowerCase()) {
      if (!timingSafeStringEqual(password, envPass)) {
        res.status(401).json({ error: 'Неверный логин или пароль' });
        return;
      }
      const passwordHash = await hashPassword(envPass);
      const existing = db
        .prepare('SELECT id FROM users WHERE username = ?')
        .get(envUser) as { id: number } | undefined;
      const now = Date.now();
      let userId: number;
      if (existing) {
        db.prepare("UPDATE users SET password_hash = ?, role = 'admin', active = 1 WHERE id = ?").run(
          passwordHash,
          existing.id
        );
        userId = existing.id;
      } else {
        const info = db
          .prepare(
            "INSERT INTO users (username, password_hash, role, active, last_ack_at, created_at) VALUES (?, ?, 'admin', 1, 0, ?)"
          )
          .run(envUser, passwordHash, now);
        userId = Number(info.lastInsertRowid);
      }

      const { rawToken } = createSession(userId);
      setSessionCookie(req, res, rawToken);
      const user = db
        .prepare('SELECT id, username, role, active, last_ack_at, created_at FROM users WHERE id = ?')
        .get(userId) as DbUser;

      res.json({ user: mapUser(user), token: rawToken, settings: getAppSettings() });
      return;
    }

    const user = db
      .prepare('SELECT id, username, password_hash, role, active, last_ack_at, created_at FROM users WHERE username = ?')
      .get(username) as DbUser | undefined;

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      res.status(401).json({ error: 'Неверный логин или пароль' });
      return;
    }

    if (user.active !== 1) {
      res.status(403).json({ error: 'Этот аккаунт отключён администратором' });
      return;
    }

    const { rawToken } = createSession(user.id);
    setSessionCookie(req, res, rawToken);

    res.json({
      user: mapUser(user),
      token: rawToken,
      settings: getAppSettings(),
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Не удалось войти' });
  }
});

app.post('/api/auth/logout', (req: AuthenticatedRequest, res: Response) => {
  if (req.sessionTokenHash) {
    deleteSession(req.sessionTokenHash);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// --- VIEW-ONLY & SHARED READ ROUTES (requireAuth) ---
app.get('/api/categories', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.sort_order,
              (SELECT COUNT(*) FROM library_channels ch WHERE ch.category_id = c.id AND ch.enabled = 1) AS channel_count
       FROM categories c
       ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all() as Array<DbCategory & { channel_count: number }>;

  res.json({
    categories: rows.map((r) => ({
      id: r.id,
      name: r.name,
      sortOrder: r.sort_order,
      channelCount: r.channel_count,
    })),
  });
});

app.get('/api/channels', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const onlyEnabled = req.userRole !== 'admin';
  const sql = onlyEnabled
    ? `SELECT ch.channel_id, ch.title, ch.handle, ch.avatar_url, ch.category_id, c.name AS category_name, ch.enabled, ch.created_at
       FROM library_channels ch
       LEFT JOIN categories c ON c.id = ch.category_id
       WHERE ch.enabled = 1
       ORDER BY c.sort_order ASC, ch.title COLLATE NOCASE ASC`
    : `SELECT ch.channel_id, ch.title, ch.handle, ch.avatar_url, ch.category_id, c.name AS category_name, ch.enabled, ch.created_at
       FROM library_channels ch
       LEFT JOIN categories c ON c.id = ch.category_id
       ORDER BY ch.created_at DESC`;

  const rows = db.prepare(sql).all() as DbLibraryChannel[];
  res.json({ channels: rows.map(mapChannel) });
});

app.post('/api/feed', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const requestedChannelId =
      typeof req.body?.onlyChannelId === 'string' && isValidChannelId(req.body.onlyChannelId)
        ? req.body.onlyChannelId
        : null;
    const requestedCategoryId =
      typeof req.body?.categoryId === 'number' && Number.isInteger(req.body.categoryId)
        ? req.body.categoryId
        : null;
    const forceRefresh = req.body?.forceRefresh === true;

    let query = `
      SELECT ch.channel_id, ch.title, ch.avatar_url, ch.category_id, c.name AS category_name
      FROM library_channels ch
      LEFT JOIN categories c ON c.id = ch.category_id
      WHERE ch.enabled = 1
    `;
    const params: Array<string | number> = [];

    if (requestedChannelId) {
      query += ' AND ch.channel_id = ?';
      params.push(requestedChannelId);
    } else if (requestedCategoryId) {
      query += ' AND ch.category_id = ?';
      params.push(requestedCategoryId);
    }

    const rows = db.prepare(query).all(...params) as Array<{
      channel_id: string;
      title: string;
      avatar_url: string;
      category_id: number | null;
      category_name: string | null;
    }>;

    const seenRows = db
      .prepare('SELECT video_id FROM seen_videos WHERE user_id = ?')
      .all(req.userId!) as Array<{ video_id: string }>;
    const seenSet = new Set(seenRows.map((r) => r.video_id));

    const settings = getAppSettings();
    const feed = await getFilteredLibraryFeed({
      channels: rows.map((r) => ({
        channelId: r.channel_id,
        title: r.title,
        avatarUrl: sanitizeHttpsUrl(r.avatar_url),
        categoryId: r.category_id,
        categoryName: r.category_name || '',
      })),
      filterShorts: settings.filterShorts,
      hideLive: settings.hideLive,
      blockedKeywords: settings.blockedKeywords,
      lastAckAt: req.lastAckAt || 0,
      seenVideoIds: seenSet,
      forceRefresh,
    });

    res.json(feed);
  } catch (err) {
    console.error('Feed error:', err);
    res.status(502).json({ error: 'Не удалось загрузить ленту с YouTube' });
  }
});

// Mark a single video seen for the current user (viewer can track read state only)
app.post('/api/updates/seen', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const videoId = req.body?.videoId;
  if (!isValidVideoId(videoId)) {
    res.status(400).json({ error: 'Некорректный ID видео' });
    return;
  }
  db.prepare(
    'INSERT OR REPLACE INTO seen_videos (user_id, video_id, seen_at) VALUES (?, ?, ?)'
  ).run(req.userId!, videoId, Date.now());
  res.json({ ok: true });
});

app.post('/api/updates/acknowledge', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const now = Date.now();
  db.prepare('UPDATE users SET last_ack_at = ? WHERE id = ?').run(now, req.userId!);
  res.json({ ok: true, lastAckAt: now });
});

// --- ADMIN ONLY: CATEGORIES ---
app.post('/api/categories', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (rawName.length < 2 || rawName.length > 40) {
    res.status(400).json({ error: 'Название категории: от 2 до 40 символов' });
    return;
  }
  try {
    const maxSort = (db.prepare('SELECT COALESCE(MAX(sort_order), -1) as m FROM categories').get() as { m: number }).m;
    const info = db
      .prepare('INSERT INTO categories (name, sort_order, created_at) VALUES (?, ?, ?)')
      .run(rawName, maxSort + 1, Date.now());
    res.status(201).json({
      category: { id: Number(info.lastInsertRowid), name: rawName, sortOrder: maxSort + 1, channelCount: 0 },
    });
  } catch (err) {
    if ((err as { code?: string })?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Такая категория уже существует' });
      return;
    }
    res.status(500).json({ error: 'Не удалось создать категорию' });
  }
});

app.patch('/api/categories/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!Number.isInteger(id) || id <= 0 || rawName.length < 2 || rawName.length > 40) {
    res.status(400).json({ error: 'Некорректное название категории' });
    return;
  }
  try {
    const info = db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(rawName, id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Категория не найдена' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    if ((err as { code?: string })?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Категория с таким именем уже есть' });
      return;
    }
    res.status(500).json({ error: 'Не удалось переименовать категорию' });
  }
});

app.delete('/api/categories/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Некорректный ID' });
    return;
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.json({ ok: true });
});

// --- ADMIN ONLY: CHANNEL LOOKUP, DISCOVERY & MANAGEMENT ---
app.get('/api/channels/resolve', requireAdmin, async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  if (!q.trim()) {
    res.status(400).json({ error: 'Введите ссылку на канал или @handle' });
    return;
  }
  try {
    const channel = await resolveChannel(q);
    res.json({ channel });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Не удалось найти канал';
    res.status(404).json({ error: message });
  }
});

app.get('/api/channels/search', requireAdmin, async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  if (q.trim().length < 2) {
    res.json({ results: [] });
    return;
  }
  try {
    const results = await searchChannels(q);
    res.json({ results });
  } catch (err) {
    console.error('Channel search error:', err);
    res.status(502).json({ error: 'Ошибка поиска каналов на YouTube' });
  }
});

app.get('/api/channels/suggest', requireAdmin, async (req: Request, res: Response) => {
  const categoryId = Number(req.query.categoryId);
  const rawLang = String(req.query.lang || '').toLowerCase();
  const lang: 'ru' | 'en' | 'es' = rawLang === 'en' ? 'en' : rawLang === 'es' ? 'es' : 'ru';
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    res.status(400).json({ error: 'Выберите категорию' });
    return;
  }
  const cat = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(categoryId) as
    | { id: number; name: string }
    | undefined;
  if (!cat) {
    res.status(404).json({ error: 'Категория не найдена' });
    return;
  }
  try {
    const query = buildCategorySearchQuery(cat.name, lang);
    const results = await searchChannels(query);
    res.json({ results, query, categoryName: cat.name });
  } catch (err) {
    console.error('Suggest error:', err);
    res.status(502).json({ error: 'Не удалось подобрать каналы с YouTube' });
  }
});

app.post('/api/channels', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawInput = typeof req.body?.input === 'string' ? req.body.input.trim() : '';
    const directId = req.body?.channelId;
    const rawCategoryId = req.body?.categoryId;
    const categoryId =
      typeof rawCategoryId === 'number' && Number.isInteger(rawCategoryId) && rawCategoryId > 0
        ? rawCategoryId
        : null;

    if (categoryId) {
      const catExists = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
      if (!catExists) {
        res.status(400).json({ error: 'Указанная категория не найдена' });
        return;
      }
    }

    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM library_channels').get() as { cnt: number };
    if (countRow.cnt >= 100) {
      res.status(400).json({ error: 'Лимит — не более 100 каналов' });
      return;
    }

    let channelData: { channelId: string; title: string; handle: string; avatarUrl: string };
    if (isValidChannelId(directId) && typeof req.body?.title === 'string' && req.body.title.trim()) {
      channelData = {
        channelId: directId,
        title: req.body.title.trim().slice(0, 120),
        handle: typeof req.body.handle === 'string' ? req.body.handle.trim().slice(0, 80) : '',
        avatarUrl: sanitizeHttpsUrl(req.body.avatarUrl),
      };
    } else if (rawInput) {
      channelData = await resolveChannel(rawInput);
    } else {
      res.status(400).json({ error: 'Укажите канал YouTube' });
      return;
    }

    const now = Date.now();
    db.prepare(
      `INSERT INTO library_channels (channel_id, title, handle, avatar_url, category_id, enabled, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)
       ON CONFLICT(channel_id) DO UPDATE SET
         title = excluded.title,
         handle = CASE WHEN excluded.handle != '' THEN excluded.handle ELSE library_channels.handle END,
         avatar_url = CASE WHEN excluded.avatar_url != '' THEN excluded.avatar_url ELSE library_channels.avatar_url END,
         category_id = excluded.category_id,
         enabled = 1`
    ).run(
      channelData.channelId,
      channelData.title,
      channelData.handle,
      channelData.avatarUrl,
      categoryId,
      now
    );

    const saved = db
      .prepare(
        `SELECT ch.channel_id, ch.title, ch.handle, ch.avatar_url, ch.category_id, c.name AS category_name, ch.enabled, ch.created_at
         FROM library_channels ch
         LEFT JOIN categories c ON c.id = ch.category_id
         WHERE ch.channel_id = ?`
      )
      .get(channelData.channelId) as DbLibraryChannel;

    res.status(201).json({ channel: mapChannel(saved) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Не удалось добавить канал';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/channels/:channelId', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { channelId } = req.params;
  if (!isValidChannelId(channelId)) {
    res.status(400).json({ error: 'Некорректный ID канала' });
    return;
  }

  const current = db
    .prepare('SELECT channel_id, enabled, category_id FROM library_channels WHERE channel_id = ?')
    .get(channelId) as { channel_id: string; enabled: number; category_id: number | null } | undefined;

  if (!current) {
    res.status(404).json({ error: 'Канал не найден' });
    return;
  }

  const nextEnabled =
    typeof req.body?.enabled === 'boolean' ? (req.body.enabled ? 1 : 0) : current.enabled;
  const nextCategoryId =
    req.body?.categoryId === null
      ? null
      : typeof req.body?.categoryId === 'number' && Number.isInteger(req.body.categoryId)
        ? req.body.categoryId
        : current.category_id;

  db.prepare('UPDATE library_channels SET enabled = ?, category_id = ? WHERE channel_id = ?').run(
    nextEnabled,
    nextCategoryId,
    channelId
  );

  const updated = db
    .prepare(
      `SELECT ch.channel_id, ch.title, ch.handle, ch.avatar_url, ch.category_id, c.name AS category_name, ch.enabled, ch.created_at
       FROM library_channels ch
       LEFT JOIN categories c ON c.id = ch.category_id
       WHERE ch.channel_id = ?`
    )
    .get(channelId) as DbLibraryChannel;

  res.json({ channel: mapChannel(updated) });
});

app.delete('/api/channels/:channelId', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { channelId } = req.params;
  if (!isValidChannelId(channelId)) {
    res.status(400).json({ error: 'Некорректный ID канала' });
    return;
  }
  db.prepare('DELETE FROM library_channels WHERE channel_id = ?').run(channelId);
  res.json({ ok: true });
});

app.post('/api/channels/import', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const incoming = req.body?.channels;
  if (!Array.isArray(incoming) || incoming.length > 100) {
    res.status(400).json({ error: 'Некорректный формат списка (максимум 100 каналов)' });
    return;
  }

  const categories = db.prepare('SELECT id, name FROM categories').all() as Array<{ id: number; name: string }>;
  const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));

  const now = Date.now();
  let imported = 0;
  const stmt = db.prepare(
    `INSERT INTO library_channels (channel_id, title, handle, avatar_url, category_id, enabled, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(channel_id) DO UPDATE SET
       title = excluded.title,
       category_id = COALESCE(excluded.category_id, library_channels.category_id),
       enabled = excluded.enabled`
  );

  const tx = db.transaction(() => {
    for (const item of incoming) {
      if (!item || typeof item !== 'object') continue;
      if (!isValidChannelId(item.channelId)) continue;
      const title =
        typeof item.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 120) : item.channelId;
      const handle = typeof item.handle === 'string' ? item.handle.trim().slice(0, 80) : '';
      const avatarUrl = sanitizeHttpsUrl(item.avatarUrl);
      const enabled = item.enabled === false ? 0 : 1;
      const catId =
        typeof item.categoryName === 'string'
          ? catByName.get(item.categoryName.trim().toLowerCase()) ?? null
          : typeof item.categoryId === 'number' && Number.isInteger(item.categoryId)
            ? item.categoryId
            : null;
      stmt.run(item.channelId, title, handle, avatarUrl, catId, enabled, now);
      imported += 1;
    }
  });

  tx();
  res.json({ ok: true, imported });
});

// --- ADMIN ONLY: USERS MANAGEMENT ---
app.get('/api/admin/users', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT id, username, role, active, last_ack_at, created_at FROM users ORDER BY created_at DESC')
    .all() as DbUser[];
  res.json({ users: rows.map(mapUser) });
});

app.post('/api/admin/users', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const username = validateUsername(req.body?.username);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = req.body?.role === 'admin' ? 'admin' : 'viewer';

    if (!username) {
      res.status(400).json({ error: 'Логин: от 3 до 32 символов (буквы, цифры, _ . -)' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Пароль должен быть от 6 до 128 символов' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const now = Date.now();
    const info = db
      .prepare(
        `INSERT INTO users (username, password_hash, role, active, last_ack_at, created_at)
         VALUES (?, ?, ?, 1, 0, ?)`
      )
      .run(username, passwordHash, role, now);

    const created = db
      .prepare('SELECT id, username, role, active, last_ack_at, created_at FROM users WHERE id = ?')
      .get(Number(info.lastInsertRowid)) as DbUser;

    res.status(201).json({ user: mapUser(created) });
  } catch (err) {
    if ((err as { code?: string })?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Пользователь с таким логином уже существует' });
      return;
    }
    console.error('Create user error:', err);
    res.status(500).json({ error: 'Не удалось создать пользователя' });
  }
});

app.patch('/api/admin/users/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Некорректный ID пользователя' });
    return;
  }

  const target = db
    .prepare('SELECT id, username, role, active, last_ack_at, created_at FROM users WHERE id = ?')
    .get(id) as DbUser | undefined;
  if (!target) {
    res.status(404).json({ error: 'Пользователь не найден' });
    return;
  }

  if (id === req.userId && (req.body?.active === false || req.body?.role === 'viewer')) {
    res.status(400).json({ error: 'Нельзя отключить или понизить собственный аккаунт' });
    return;
  }

  const nextActive =
    typeof req.body?.active === 'boolean' ? (req.body.active ? 1 : 0) : target.active;
  const nextRole =
    req.body?.role === 'admin' || req.body?.role === 'viewer' ? req.body.role : target.role;

  db.prepare('UPDATE users SET active = ?, role = ? WHERE id = ?').run(nextActive, nextRole, id);

  if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length > 0) {
    if (req.body.newPassword.length < 6 || req.body.newPassword.length > 128) {
      res.status(400).json({ error: 'Новый пароль должен быть от 6 до 128 символов' });
      return;
    }
    const newHash = await hashPassword(req.body.newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, id);
    if (id !== req.userId) deleteAllUserSessions(id);
  }

  if (nextActive === 0) {
    deleteAllUserSessions(id);
  }

  const updated = db
    .prepare('SELECT id, username, role, active, last_ack_at, created_at FROM users WHERE id = ?')
    .get(id) as DbUser;

  res.json({ user: mapUser(updated) });
});

app.delete('/api/admin/users/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Некорректный ID' });
    return;
  }
  if (id === req.userId) {
    res.status(400).json({ error: 'Нельзя удалить текущий аккаунт администратора' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

// --- ADMIN ONLY: GLOBAL FILTERS ---
app.get('/api/admin/settings', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  res.json({ settings: getAppSettings() });
});

app.patch('/api/admin/settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const current = getAppSettings();
  const filterShorts =
    typeof req.body?.filterShorts === 'boolean' ? req.body.filterShorts : current.filterShorts;
  const hideLive =
    typeof req.body?.hideLive === 'boolean' ? req.body.hideLive : current.hideLive;
  const blockedKeywords =
    typeof req.body?.blockedKeywords === 'string'
      ? req.body.blockedKeywords.slice(0, 400)
      : current.blockedKeywords;

  db.prepare(
    `INSERT OR REPLACE INTO app_settings (id, filter_shorts, hide_live, blocked_keywords)
     VALUES (1, ?, ?, ?)`
  ).run(filterShorts ? 1 : 0, hideLive ? 1 : 0, blockedKeywords);

  res.json({ settings: { filterShorts, hideLive, blockedKeywords } });
});

app.post('/api/admin/settings/reset', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  db.prepare(
    `INSERT OR REPLACE INTO app_settings (id, filter_shorts, hide_live, blocked_keywords)
     VALUES (1, 1, 1, '')`
  ).run();
  res.json({
    settings: { filterShorts: true, hideLive: true, blockedKeywords: '' },
  });
});

// --- AUTHENTICATED VIDEO CAPTIONS & LIVE TRANSLATION (available to viewers + admins) ---
app.get('/api/video/:videoId/captions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { videoId } = req.params;
  if (!isValidVideoId(videoId)) {
    res.status(400).json({ error: 'Некорректный ID видео' });
    return;
  }
  try {
    const data = await getVideoCaptions(videoId);
    res.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Не удалось загрузить субтитры';
    res.status(502).json({ error: message });
  }
});

app.post('/api/video/:videoId/translate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { videoId } = req.params;
  if (!isValidVideoId(videoId)) {
    res.status(400).json({ error: 'Некорректный ID видео' });
    return;
  }
  const startIndex = Number(req.body?.startIndex) || 0;
  const count = Number(req.body?.count) || 20;
  try {
    const result = await translateCueBatch(videoId, startIndex, count);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка перевода субтитров';
    res.status(502).json({ error: message });
  }
});

app.post('/api/video/:videoId/translate-segment', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { videoId } = req.params;
  if (!isValidVideoId(videoId)) {
    res.status(400).json({ error: 'Некорректный ID видео' });
    return;
  }
  const startSec = Number(req.body?.startSec);
  const safeStart = Number.isFinite(startSec) ? Math.max(0, startSec) : 0;
  try {
    const result = await translateVideoSegment(videoId, safeStart);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка перевода фрагмента видео';
    res.status(502).json({ error: message });
  }
});

app.post('/api/video/:videoId/translate-meta', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { videoId } = req.params;
  if (!isValidVideoId(videoId)) {
    res.status(400).json({ error: 'Некорректный ID видео' });
    return;
  }
  const title = typeof req.body?.title === 'string' ? req.body.title : '';
  const description = typeof req.body?.description === 'string' ? req.body.description : '';
  if (!title && !description) {
    res.status(400).json({ error: 'Нет текста для перевода' });
    return;
  }
  try {
    const result = await translateVideoMeta(videoId, title, description);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка перевода описания';
    res.status(502).json({ error: message });
  }
});

// --- VITE DEV MIDDLEWARE / STATIC PRODUCTION ---
async function startServer() {
  if (!isProd) {
    // Ensure Vite disables HMR and WebSocket transport in proxied iframe dev mode
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // Vite 8 still injects /@vite/client with port 24678 even when hmr/ws are false
    // in middlewareMode. Serve a WebSocket-free stub that keeps dev CSS/TSX working.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || !queryToInject) return url;
  const idx = url.indexOf('#');
  const hash = idx >= 0 ? url.slice(idx) : '';
  const base = idx >= 0 ? url.slice(0, idx) : url;
  return base + (base.includes('?') ? '&' : '?') + queryToInject + hash;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req: Request, res: Response) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'Не найдено' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`YouTube Чистый запущен на порту ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Ошибка запуска сервера:', err);
  process.exit(1);
});
