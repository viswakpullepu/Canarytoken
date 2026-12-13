import Redis from 'ioredis';
import crypto from 'crypto';
import os from 'os';
import path from 'path';

const REDIS_COOLDOWN_MS = 60_000;
const WEBHOOK_TIMEOUT_MS = 3_000;
const RATE_LIMIT_WINDOW_SEC = 60;
const RATE_LIMIT_MAX_HITS = 25;

interface SQLiteStatement {
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Record<string, unknown>[];
  run: (...params: unknown[]) => unknown;
}

interface SQLiteDb {
  exec: (sql: string) => void;
  prepare: (sql: string) => SQLiteStatement;
}

export type Token = {
  id: string;
  user_id: string;
  token_name: string;
  memo: string;
  redirect_url: string;
  payload_type?: 'invisible' | 'redirect' | 'fake_login';
  created_at: string;
  expires_at?: string;
  max_triggers?: number;
  trigger_count?: number;
  is_paused?: boolean;
  tags?: string[];
};

export type Alert = {
  id: string;
  token_id: string;
  attacker_ip: string;
  user_agent: string;
  location: string;
  triggered_at: string;
  token_name?: string;
  memo?: string;
  tags?: string[];
  status?: 'new' | 'investigating' | 'resolved';
  notes?: string;
  hardware_concurrency?: number;
  device_memory?: number;
  screen_resolution?: string;
  timezone?: string;
  language?: string;
  device_model?: string;
  os_platform?: string;
  gpu_renderer?: string;
  battery_level?: string;
  connection_type?: string;
  touch_points?: number;
  exact_lat?: number;
  exact_lon?: number;
  local_ip?: string;
  threat_id?: string;
  captured_credentials?: string;
  color_depth?: number;
  dark_mode?: boolean;
  referrer?: string;
  clipboard_text?: string;
  dwell_time_ms?: number;
  camera_image?: string;
  device_posture?: string;
  open_ports?: string[];
  has_adblocker?: boolean;
  behavioral_data?: Record<string, unknown>;
  hacker_extensions?: string[];
  developer_fonts?: string[];
  local_router_ip?: string;
  is_sandbox_bot?: boolean;
  peripheral_count?: { webcams?: number; mics?: number; speakers?: number };
  network_speed?: { downlink_mbps?: number; ping_ms?: number };
  installed_apps?: string[];
  accessibility_settings?: string[];
  cpu_benchmark_score?: number;
  estimated_storage_gb?: number;
  vpn_mismatch?: boolean;
  webgl_fingerprint?: string;
};

let redisInstance: Redis | null = null;
let redisCooldownUntil = 0;
let sqliteDbInstance: SQLiteDb | null = null;
let sqliteInitFailed = false;

function resetRedisInstance() {
  if (redisInstance) {
    try {
      redisInstance.disconnect();
    } catch {
      // Ignore disconnect errors on failed client
    }
    redisInstance = null;
  }
  redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS;
}

export function getRedis(): Redis | null {
  if (Date.now() < redisCooldownUntil) {
    return null;
  }
  if (redisInstance) return redisInstance;

  const redisUrl = process.env.REDIS_URL || process.env.KV_URL || '';
  if (!redisUrl) {
    return null;
  }

  try {
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    client.on('error', (err) => {
      console.warn('Redis error, activating cooldown fallback:', err.message);
      if (redisInstance === client) {
        resetRedisInstance();
      }
    });
    redisInstance = client;
    return redisInstance;
  } catch (err) {
    console.error('Failed to initialize Redis client:', err);
    redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS;
    return null;
  }
}

async function runRedis<T>(operation: (redis: Redis) => Promise<T>): Promise<{ ok: boolean; value?: T }> {
  const redis = getRedis();
  if (!redis) return { ok: false };

  try {
    if (redis.status === 'wait') {
      await redis.connect();
    } else if (redis.status !== 'ready') {
      resetRedisInstance();
      return { ok: false };
    }
    const value = await operation(redis);
    return { ok: true, value };
  } catch (err) {
    console.warn('Redis operation failed, falling back:', (err as Error)?.message || err);
    resetRedisInstance();
    return { ok: false };
  }
}

function loadSqliteModule(): { DatabaseSync: new (path: string) => SQLiteDb } | null {
  const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
  if (typeof getBuiltin === 'function') {
    const mod = getBuiltin('node:sqlite') as { DatabaseSync?: new (path: string) => SQLiteDb } | undefined;
    if (mod?.DatabaseSync) return { DatabaseSync: mod.DatabaseSync };
  }
  if (typeof require === 'function') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('node:sqlite') as { DatabaseSync: new (path: string) => SQLiteDb };
  }
  return null;
}

function initSQLiteAt(dbPath: string): SQLiteDb {
  const sqliteMod = loadSqliteModule();
  if (!sqliteMod) throw new Error('node:sqlite is unavailable');
  const db = new sqliteMod.DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      token_name TEXT,
      memo TEXT,
      redirect_url TEXT,
      payload_type TEXT,
      created_at TEXT,
      expires_at TEXT,
      max_triggers INTEGER,
      trigger_count INTEGER,
      is_paused INTEGER,
      tags TEXT
    );
    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      token_id TEXT,
      user_id TEXT,
      attacker_ip TEXT,
      user_agent TEXT,
      location TEXT,
      triggered_at TEXT,
      token_name TEXT,
      memo TEXT,
      status TEXT,
      notes TEXT,
      details_json TEXT
    );
    CREATE TABLE IF NOT EXISTS users (
      username TEXT PRIMARY KEY,
      password_hash TEXT,
      role TEXT DEFAULT 'user',
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS settings (
      user_id TEXT PRIMARY KEY,
      settings_json TEXT
    );
    CREATE TABLE IF NOT EXISTS access_requests (
      id TEXT PRIMARY KEY,
      username TEXT,
      reason TEXT,
      status TEXT,
      requested_at TEXT
    );
  `);

  const addCol = (table: string, col: string, type: string) => {
    try {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
    } catch {
      // Column already exists
    }
  };

  for (const col of ['user_id', 'redirect_url', 'payload_type', 'expires_at', 'tags']) {
    addCol('tokens', col, 'TEXT');
  }
  for (const col of ['max_triggers', 'trigger_count', 'is_paused']) {
    addCol('tokens', col, 'INTEGER');
  }
  for (const col of ['user_id', 'location', 'token_name', 'memo', 'status', 'notes', 'details_json']) {
    addCol('alerts', col, 'TEXT');
  }
  addCol('users', 'role', 'TEXT');

  return db;
}

function getSQLiteDb(): SQLiteDb | null {
  if (sqliteDbInstance) return sqliteDbInstance;
  if (sqliteInitFailed) return null;

  const candidates = process.env.VERCEL
    ? [path.join(os.tmpdir(), 'canary.db')]
    : [path.join(process.cwd(), 'canary.db'), path.join(os.tmpdir(), 'canary.db')];

  for (const candidate of candidates) {
    try {
      sqliteDbInstance = initSQLiteAt(candidate);
      return sqliteDbInstance;
    } catch (err) {
      console.warn(`SQLite init failed at ${candidate}:`, (err as Error)?.message || err);
    }
  }

  sqliteInitFailed = true;
  return null;
}

// In-memory fallback persisted on globalThis across Next.js HMR/reloads
const globalStore = globalThis as unknown as {
  __memoryTokens?: Map<string, Token>;
  __memoryUserTokens?: Map<string, Set<string>>;
  __memoryAlerts?: Map<string, Alert[]>;
  __memoryAlertLookup?: Map<string, string>;
  __memorySettings?: Map<string, Record<string, unknown>>;
  __memoryUsers?: Map<string, { username: string; passwordHash: string; role: 'admin' | 'user'; created_at: string }>;
  __memoryRateLimits?: Map<string, { count: number; expiresAt: number }>;
};

const memoryTokens: Map<string, Token> = (globalStore.__memoryTokens ??= new Map());
const memoryUserTokens: Map<string, Set<string>> = (globalStore.__memoryUserTokens ??= new Map());
const memoryAlerts: Map<string, Alert[]> = (globalStore.__memoryAlerts ??= new Map());
const memoryAlertLookup: Map<string, string> = (globalStore.__memoryAlertLookup ??= new Map());
export const memorySettings: Map<string, Record<string, unknown>> = (globalStore.__memorySettings ??= new Map());
export const memoryUsers: Map<string, { username: string; passwordHash: string; role: 'admin' | 'user'; created_at: string }> =
  (globalStore.__memoryUsers ??= new Map());
const memoryRateLimits: Map<string, { count: number; expiresAt: number }> =
  (globalStore.__memoryRateLimits ??= new Map());

async function checkRateLimit(ip: string): Promise<boolean> {
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' || ip === 'Unknown IP') {
    return true;
  }

  const redisRes = await runRedis(async (redis) => {
    const key = `rate_limit:${ip}`;
    const hits = await redis.incr(key);
    if (hits === 1) await redis.expire(key, RATE_LIMIT_WINDOW_SEC);
    return hits <= RATE_LIMIT_MAX_HITS;
  });
  if (redisRes.ok && redisRes.value !== undefined) {
    return redisRes.value;
  }

  const now = Date.now();
  if (memoryRateLimits.size > 1000) {
    for (const [k, entry] of memoryRateLimits.entries()) {
      if (now > entry.expiresAt) memoryRateLimits.delete(k);
    }
  }

  const entry = memoryRateLimits.get(ip);
  if (!entry || now > entry.expiresAt) {
    memoryRateLimits.set(ip, { count: 1, expiresAt: now + RATE_LIMIT_WINDOW_SEC * 1000 });
    return true;
  }
  entry.count += 1;
  return entry.count <= RATE_LIMIT_MAX_HITS;
}

function rowToToken(row: Record<string, unknown>): Token {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    token_name: String(row.token_name || ''),
    memo: String(row.memo || ''),
    redirect_url: String(row.redirect_url || ''),
    payload_type: (row.payload_type as Token['payload_type']) || 'invisible',
    created_at: String(row.created_at),
    expires_at: row.expires_at ? String(row.expires_at) : undefined,
    max_triggers: row.max_triggers != null ? Number(row.max_triggers) : undefined,
    trigger_count: row.trigger_count != null ? Number(row.trigger_count) : 0,
    is_paused: Boolean(row.is_paused),
    tags: typeof row.tags === 'string' && row.tags ? (JSON.parse(row.tags) as string[]) : [],
  };
}

function rowToAlert(row: Record<string, unknown>): Alert {
  const details =
    typeof row.details_json === 'string' && row.details_json
      ? (JSON.parse(row.details_json) as Partial<Alert>)
      : {};
  return {
    ...details,
    id: String(row.id),
    token_id: String(row.token_id),
    attacker_ip: String(row.attacker_ip || ''),
    user_agent: String(row.user_agent || ''),
    location: String(row.location || ''),
    triggered_at: String(row.triggered_at),
    token_name: row.token_name ? String(row.token_name) : undefined,
    memo: row.memo ? String(row.memo) : undefined,
    status: (row.status as Alert['status']) || 'new',
    notes: row.notes ? String(row.notes) : undefined,
  };
}

export async function getToken(id: string): Promise<Token | null> {
  const redisRes = await runRedis(async (redis) => {
    const data = await redis.get(`token:${id}`);
    return data ? (JSON.parse(data) as Token) : null;
  });

  if (redisRes.ok) {
    if (redisRes.value) {
      memoryTokens.set(id, redisRes.value);
    }
    return redisRes.value ?? null;
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const row = db.prepare('SELECT * FROM tokens WHERE id = ?').get(id);
      if (row) {
        const token = rowToToken(row);
        memoryTokens.set(id, token);
        return token;
      }
      return null;
    } catch (err) {
      console.error('SQLite get token error:', err);
    }
  }

  return memoryTokens.get(id) || null;
}

export async function getTokens(user_id: string): Promise<Token[]> {
  const redisRes = await runRedis(async (redis) => {
    const tokenIds = await redis.smembers(`user_tokens:${user_id}`);
    const tokens: Token[] = [];
    for (const id of tokenIds) {
      const data = await redis.get(`token:${id}`);
      if (data) tokens.push(JSON.parse(data) as Token);
    }
    return tokens.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  });

  if (redisRes.ok && redisRes.value) {
    return redisRes.value;
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const rows = db.prepare('SELECT * FROM tokens WHERE user_id = ? ORDER BY created_at DESC').all(user_id);
      return rows.map(rowToToken);
    } catch (err) {
      console.error('SQLite get tokens error:', err);
    }
  }

  const userIds = memoryUserTokens.get(user_id);
  if (!userIds) return [];
  const tokens: Token[] = [];
  for (const id of userIds) {
    const t = memoryTokens.get(id);
    if (t) tokens.push(t);
  }
  return tokens.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export async function getAlerts(user_id: string): Promise<Alert[]> {
  const redisRes = await runRedis(async (redis) => {
    const alertsData = await redis.lrange(`alerts:${user_id}`, 0, 49);
    return alertsData.map((a) => JSON.parse(a) as Alert);
  });

  if (redisRes.ok && redisRes.value) {
    return redisRes.value;
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const rows = db
        .prepare('SELECT * FROM alerts WHERE user_id = ? ORDER BY triggered_at DESC LIMIT 50')
        .all(user_id);
      return rows.map(rowToAlert);
    } catch (err) {
      console.error('SQLite get alerts error:', err);
    }
  }

  return memoryAlerts.get(user_id) || [];
}

export async function createToken(
  user_id: string,
  token_name: string,
  memo: string,
  redirect_url: string = '',
  payload_type: 'invisible' | 'redirect' | 'fake_login' = 'invisible',
  max_triggers?: number,
  expires_at?: string,
  tags?: string[]
): Promise<Token> {
  const id = crypto.randomUUID();
  const newToken: Token = {
    id,
    user_id,
    token_name,
    memo,
    redirect_url,
    payload_type,
    created_at: new Date().toISOString(),
    tags: tags || [],
    trigger_count: 0,
  };
  if (max_triggers && Number.isFinite(Number(max_triggers)) && Number(max_triggers) > 0) {
    newToken.max_triggers = Number(max_triggers);
  }
  if (expires_at) newToken.expires_at = expires_at;

  memoryTokens.set(id, newToken);
  if (!memoryUserTokens.has(user_id)) {
    memoryUserTokens.set(user_id, new Set());
  }
  memoryUserTokens.get(user_id)!.add(id);

  await runRedis(async (redis) => {
    await redis.set(`token:${id}`, JSON.stringify(newToken));
    await redis.set(`token_lookup:${id}`, user_id);
    await redis.sadd(`user_tokens:${user_id}`, id);
    await redis.lpush(`tokens:${user_id}`, JSON.stringify(newToken));
  });

  const db = getSQLiteDb();
  if (db) {
    try {
      db.prepare(`
        INSERT INTO tokens (id, user_id, token_name, memo, redirect_url, payload_type, created_at, expires_at, max_triggers, trigger_count, is_paused, tags)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        newToken.id,
        newToken.user_id,
        newToken.token_name,
        newToken.memo,
        newToken.redirect_url,
        newToken.payload_type || 'invisible',
        newToken.created_at,
        newToken.expires_at || null,
        newToken.max_triggers ?? null,
        newToken.trigger_count || 0,
        newToken.is_paused ? 1 : 0,
        JSON.stringify(newToken.tags || [])
      );
    } catch (err) {
      console.error('SQLite create token error:', err);
    }
  }

  return newToken;
}

export async function getSettings(user_id: string): Promise<Record<string, unknown>> {
  const redisRes = await runRedis(async (redis) => {
    const settingsStr = await redis.get(`settings:${user_id}`);
    return settingsStr ? (JSON.parse(settingsStr) as Record<string, unknown>) : {};
  });
  if (redisRes.ok && redisRes.value) {
    return redisRes.value;
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const row = db.prepare('SELECT settings_json FROM settings WHERE user_id = ?').get(user_id);
      if (row && typeof row.settings_json === 'string') {
        return JSON.parse(row.settings_json) as Record<string, unknown>;
      }
    } catch (err) {
      console.error('SQLite get settings error:', err);
    }
  }

  return memorySettings.get(user_id) || {};
}

export async function setSettings(
  user_id: string,
  newSettings: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const existing = await getSettings(user_id);
  const updated: Record<string, unknown> = { ...existing, ...newSettings };
  memorySettings.set(user_id, updated);

  await runRedis(async (redis) => {
    await redis.set(`settings:${user_id}`, JSON.stringify(updated));
  });

  const db = getSQLiteDb();
  if (db) {
    try {
      db.prepare('INSERT OR REPLACE INTO settings (user_id, settings_json) VALUES (?, ?)').run(
        user_id,
        JSON.stringify(updated)
      );
    } catch (err) {
      console.error('SQLite set settings error:', err);
    }
  }

  return updated;
}

export const getUserSettings = getSettings;
export const saveUserSettings = setSettings;

async function sendNtfyNotification(alert: Alert, userId: string, isTelemetry: boolean = false) {
  try {
    const settings = await getSettings(userId);
    const ntfyTopic = typeof settings?.ntfy_topic === 'string' ? settings.ntfy_topic.trim() : '';
    if (!ntfyTopic) return;

    const title = isTelemetry ? 'Advanced Telemetry Recovered' : 'Tripwire Triggered!';
    let body = `🚨 Tripwire: ${alert.token_name || 'Unknown'}
📍 IP: ${alert.attacker_ip}
🌍 Location: ${alert.location || 'Unknown'}
💻 Device: ${alert.device_model || alert.os_platform || 'Unknown'}
⏱️ Time: ${new Date(alert.triggered_at).toLocaleString()}`;

    if (alert.gpu_renderer) body += `\n🎮 GPU: ${alert.gpu_renderer}`;
    if (alert.battery_level) body += `\n🔋 Battery: ${alert.battery_level}`;
    if (alert.open_ports && alert.open_ports.length > 0) body += `\n🚪 Open Ports: ${alert.open_ports.join(', ')}`;
    if (alert.clipboard_text) body += `\n📋 Clipboard: ${alert.clipboard_text.substring(0, 100)}`;
    if (alert.camera_image) body += `\n📸 Camera: Photo Captured!`;
    if (alert.network_speed?.downlink_mbps) body += `\n⚡ Network: ${alert.network_speed.downlink_mbps} Mbps`;
    if (alert.threat_id) body += `\n🕵️ Threat ID: ${alert.threat_id}`;

    await fetch(`https://ntfy.sh/${encodeURIComponent(ntfyTopic)}`, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      headers: {
        Title: title,
        Tags: isTelemetry ? 'microscope' : 'warning',
        Priority: isTelemetry ? '3' : '4',
      },
    });
  } catch (err) {
    console.error('Ntfy notification failed:', err);
  }
}

async function sendDiscordWebhook(alert: Alert, user_id: string, isTelemetry: boolean = false) {
  let webhookUrl = process.env.DISCORD_WEBHOOK_URL || '';

  try {
    const settings = await getSettings(user_id);
    if (typeof settings?.discord_webhook === 'string' && settings.discord_webhook.trim()) {
      webhookUrl = settings.discord_webhook.trim();
    }
  } catch {
    // Ignore settings lookup errors for notifications
  }

  if (!webhookUrl) return;

  const fields = [
    { name: 'Token Name', value: alert.token_name || 'Unknown', inline: true },
    { name: 'Threat ID', value: alert.threat_id || (isTelemetry ? 'Unknown' : 'Pending...'), inline: true },
    { name: 'IP Address', value: alert.attacker_ip || 'Unknown', inline: true },
    { name: 'Location', value: alert.location || 'Unknown', inline: true },
    { name: 'Device OS', value: alert.os_platform || 'Unknown', inline: true },
    { name: 'Target Context', value: alert.memo || 'None', inline: false },
  ];

  if (isTelemetry) {
    if (alert.gpu_renderer) fields.push({ name: 'GPU Renderer', value: alert.gpu_renderer, inline: true });
    if (alert.battery_level) fields.push({ name: 'Battery', value: alert.battery_level, inline: true });
    if (alert.captured_credentials) {
      fields.push({ name: 'Captured Credentials', value: alert.captured_credentials, inline: false });
    }
    if (alert.open_ports && alert.open_ports.length > 0) {
      fields.push({ name: 'Open Ports', value: alert.open_ports.join(', '), inline: false });
    }
    if (alert.clipboard_text) {
      fields.push({ name: 'Clipboard', value: alert.clipboard_text.substring(0, 1000), inline: false });
    }
    if (alert.camera_image) {
      fields.push({ name: 'Camera', value: 'Photo Captured (Check Dashboard)', inline: true });
    }
  }

  const embed = {
    title: isTelemetry ? '🚨 Advanced Telemetry Recovered' : '🚨 Tripwire Triggered!',
    color: isTelemetry ? 0x9c27b0 : 0xff0000,
    fields,
    timestamp: new Date().toISOString(),
  };

  try {
    await fetch(webhookUrl, {
      method: 'POST',
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [embed] }),
    });
  } catch {
    console.error('Discord webhook failed');
  }
}

export async function createAlertWithToken(
  token_id: string,
  attacker_ip: string,
  user_agent: string,
  location: string = 'Unknown Location'
): Promise<{ alert: Alert; token: Token | null }> {
  const id = crypto.randomUUID();
  const newAlert: Alert = {
    id,
    token_id,
    attacker_ip,
    user_agent,
    location,
    triggered_at: new Date().toISOString(),
    status: 'new',
  };

  const token = await getToken(token_id);
  if (!token) {
    return { alert: newAlert, token: null };
  }

  if (!(await checkRateLimit(attacker_ip))) {
    console.warn(`Rate limit exceeded for IP ${attacker_ip}`);
    return { alert: newAlert, token };
  }

  if (token.is_paused) return { alert: newAlert, token };
  if (token.expires_at && new Date() > new Date(token.expires_at)) return { alert: newAlert, token };
  if (token.max_triggers !== undefined && (token.trigger_count || 0) >= token.max_triggers) {
    return { alert: newAlert, token };
  }

  const newCount = (token.trigger_count || 0) + 1;
  token.trigger_count = newCount;
  memoryTokens.set(token_id, token);

  const user_id = token.user_id;
  newAlert.token_name = token.token_name;
  newAlert.memo = token.memo;
  if (token.tags && token.tags.length > 0) {
    newAlert.tags = token.tags;
  }

  if (!memoryAlerts.has(user_id)) {
    memoryAlerts.set(user_id, []);
  }
  const userAlerts = memoryAlerts.get(user_id)!;
  userAlerts.unshift(newAlert);
  if (userAlerts.length > 50) userAlerts.pop();
  memoryAlertLookup.set(id, user_id);

  await runRedis(async (redis) => {
    await redis.set(`token:${token_id}`, JSON.stringify(token));
    await redis.lpush(`alerts:${user_id}`, JSON.stringify(newAlert));
    await redis.set(`alert_lookup:${id}`, user_id);
    await redis.ltrim(`alerts:${user_id}`, 0, 49);
  });

  const db = getSQLiteDb();
  if (db) {
    try {
      db.prepare('UPDATE tokens SET trigger_count = ? WHERE id = ?').run(newCount, token_id);
      db.prepare(`
        INSERT INTO alerts (id, token_id, user_id, attacker_ip, user_agent, location, triggered_at, token_name, memo, status, notes, details_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        newAlert.id,
        newAlert.token_id,
        user_id,
        newAlert.attacker_ip,
        newAlert.user_agent,
        newAlert.location,
        newAlert.triggered_at,
        newAlert.token_name || null,
        newAlert.memo || null,
        newAlert.status || 'new',
        null,
        JSON.stringify(newAlert.tags ? { tags: newAlert.tags } : {})
      );
    } catch (err) {
      console.error('SQLite create alert error:', err);
    }
  }

  await Promise.allSettled([
    sendDiscordWebhook(newAlert, user_id, false),
    sendNtfyNotification(newAlert, user_id, false),
  ]);

  return { alert: newAlert, token };
}

export async function createAlert(
  token_id: string,
  attacker_ip: string,
  user_agent: string,
  location: string = 'Unknown Location'
): Promise<Alert> {
  const { alert } = await createAlertWithToken(token_id, attacker_ip, user_agent, location);
  return alert;
}

export async function updateAlertDetails(
  alert_id: string,
  details: Partial<Alert>,
  options: { notify?: boolean; expectedUserId?: string } = {}
): Promise<Alert | null> {
  const notify = options.notify !== false;
  const expectedUserId = options.expectedUserId;

  let user_id = memoryAlertLookup.get(alert_id) || null;
  if (!user_id) {
    const redisRes = await runRedis(async (redis) => redis.get(`alert_lookup:${alert_id}`));
    if (redisRes.ok && redisRes.value) {
      user_id = redisRes.value;
    }
  }

  if (expectedUserId && user_id && user_id !== expectedUserId) {
    return null;
  }

  let updatedAlert: Alert | null = null;

  if (user_id) {
    const list = memoryAlerts.get(user_id);
    if (list) {
      const alert = list.find((a) => a.id === alert_id);
      if (alert) {
        Object.assign(alert, details);
        updatedAlert = alert;
      }
    }
  }

  if (user_id) {
    const redisRes = await runRedis(async (redis) => {
      const script = `
        local user_id = redis.call("GET", "alert_lookup:" .. KEYS[1])
        if not user_id then return nil end
        local alerts = redis.call("LRANGE", "alerts:" .. user_id, 0, 50)
        for i, alert_str in ipairs(alerts) do
          local alert = cjson.decode(alert_str)
          if alert.id == KEYS[1] then
            local details = cjson.decode(ARGV[1])
            for k, v in pairs(details) do
              alert[k] = v
            end
            local updated_str = cjson.encode(alert)
            redis.call("LSET", "alerts:" .. user_id, i - 1, updated_str)
            return updated_str
          end
        end
        return nil
      `;
      const result = await redis.eval(script, 1, alert_id, JSON.stringify(details));
      return result && typeof result === 'string' ? (JSON.parse(result) as Alert) : null;
    });
    if (redisRes.ok && redisRes.value) {
      updatedAlert = redisRes.value;
    }
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const row = db.prepare('SELECT * FROM alerts WHERE id = ?').get(alert_id);
      if (row) {
        const rowUserId = String(row.user_id || '');
        if (expectedUserId && rowUserId !== expectedUserId) {
          return null;
        }
        user_id = user_id || rowUserId;

        const existingDetails =
          typeof row.details_json === 'string' && row.details_json
            ? (JSON.parse(row.details_json) as Partial<Alert>)
            : {};
        const updatedDetails = { ...existingDetails, ...details };

        const tokenName = details.token_name !== undefined ? details.token_name : row.token_name;
        const status = details.status !== undefined ? details.status : row.status;
        const notes = details.notes !== undefined ? details.notes : row.notes;

        db.prepare(`
          UPDATE alerts
          SET token_name = ?, status = ?, notes = ?, details_json = ?
          WHERE id = ?
        `).run(tokenName ?? null, status ?? null, notes ?? null, JSON.stringify(updatedDetails), alert_id);

        if (!updatedAlert) {
          updatedAlert = {
            ...updatedDetails,
            id: String(row.id),
            token_id: String(row.token_id),
            attacker_ip: String(row.attacker_ip || ''),
            user_agent: String(row.user_agent || ''),
            location: String(row.location || ''),
            triggered_at: String(row.triggered_at),
            token_name: tokenName ? String(tokenName) : undefined,
            memo: row.memo ? String(row.memo) : undefined,
            status: (status as Alert['status']) || 'new',
            notes: notes ? String(notes) : undefined,
          };
        }
      }
    } catch (err) {
      console.error('SQLite update alert error:', err);
    }
  }

  if (notify && updatedAlert && user_id) {
    await Promise.allSettled([
      sendDiscordWebhook(updatedAlert, user_id, true),
      sendNtfyNotification(updatedAlert, user_id, true),
    ]);
  }

  return updatedAlert;
}

export type UserRecord = {
  username: string;
  passwordHash: string;
  role: 'admin' | 'user';
  created_at: string;
};

export type PublicUser = Omit<UserRecord, 'passwordHash'>;

let usersResetChecked = false;

export async function clearLegacyUsersOnce(): Promise<void> {
  if (usersResetChecked) return;
  usersResetChecked = true;

  await runRedis(async (redis) => {
    const migrated = await redis.get('auth:migrated_admin_v1');
    if (migrated) return;
    const oldKeys = await redis.keys('auth:user:*');
    if (oldKeys.length > 0) {
      await redis.del(...oldKeys);
    }
    await redis.del('auth:users');
    await redis.set('auth:migrated_admin_v1', '1');
  });

  const db = getSQLiteDb();
  if (db) {
    try {
      const migratedRow = db.prepare('SELECT settings_json FROM settings WHERE user_id = ?').get('__auth_migrated_v1');
      if (!migratedRow) {
        db.prepare('DELETE FROM users').run();
        db.prepare('INSERT OR REPLACE INTO settings (user_id, settings_json) VALUES (?, ?)').run(
          '__auth_migrated_v1',
          JSON.stringify({ migrated: true })
        );
      }
    } catch (err) {
      console.error('SQLite user migration error:', err);
    }
  }
}

export async function getUserRecord(username: string): Promise<UserRecord | null> {
  const normalizedUsername = username.toLowerCase().trim();
  const redisRes = await runRedis(async (redis) => {
    const userStr = await redis.get(`auth:user:${normalizedUsername}`);
    if (!userStr) return null;
    const user = JSON.parse(userStr) as Partial<UserRecord>;
    if (!user.passwordHash) return null;
    return {
      username: normalizedUsername,
      passwordHash: user.passwordHash,
      role: user.role === 'admin' ? 'admin' : 'user',
      created_at: user.created_at || new Date().toISOString(),
    } as UserRecord;
  });
  if (redisRes.ok) {
    return redisRes.value ?? null;
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const row = db
        .prepare('SELECT username, password_hash, role, created_at FROM users WHERE username = ?')
        .get(normalizedUsername);
      if (row && typeof row.password_hash === 'string') {
        return {
          username: normalizedUsername,
          passwordHash: row.password_hash,
          role: row.role === 'admin' ? 'admin' : 'user',
          created_at: String(row.created_at || new Date().toISOString()),
        };
      }
      return null;
    } catch (err) {
      console.error('SQLite get user error:', err);
    }
  }

  return memoryUsers.get(normalizedUsername) || null;
}

export async function getUserPasswordHash(username: string): Promise<string | null> {
  const rec = await getUserRecord(username);
  return rec ? rec.passwordHash : null;
}

export async function upsertUser(
  username: string,
  passwordHash: string,
  role: 'admin' | 'user' = 'user'
): Promise<PublicUser> {
  const normalizedUsername = username.toLowerCase().trim();
  const existing = await getUserRecord(normalizedUsername);
  const userData: UserRecord = {
    username: normalizedUsername,
    passwordHash,
    role,
    created_at: existing?.created_at || new Date().toISOString(),
  };
  memoryUsers.set(normalizedUsername, userData);

  await runRedis(async (redis) => {
    await redis.set(`auth:user:${normalizedUsername}`, JSON.stringify(userData));
    await redis.sadd('auth:users', normalizedUsername);
  });

  const db = getSQLiteDb();
  if (db) {
    try {
      db.prepare('INSERT OR REPLACE INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)').run(
        normalizedUsername,
        passwordHash,
        role,
        userData.created_at
      );
    } catch (err) {
      console.error('SQLite set user error:', err);
    }
  }

  return { username: userData.username, role: userData.role, created_at: userData.created_at };
}

export async function setUserPasswordHash(username: string, passwordHash: string): Promise<void> {
  await upsertUser(username, passwordHash, 'user');
}

export async function listUsers(): Promise<PublicUser[]> {
  const redisRes = await runRedis(async (redis) => {
    const names = await redis.smembers('auth:users');
    const users: PublicUser[] = [];
    for (const name of names) {
      const userStr = await redis.get(`auth:user:${name}`);
      if (userStr) {
        const u = JSON.parse(userStr) as Partial<UserRecord>;
        users.push({
          username: name,
          role: u.role === 'admin' ? 'admin' : 'user',
          created_at: u.created_at || new Date().toISOString(),
        });
      }
    }
    return users.sort((a, b) => a.username.localeCompare(b.username));
  });

  if (redisRes.ok && redisRes.value) {
    return redisRes.value;
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const rows = db.prepare('SELECT username, role, created_at FROM users ORDER BY username ASC').all();
      return rows.map((r) => ({
        username: String(r.username),
        role: r.role === 'admin' ? 'admin' : 'user',
        created_at: String(r.created_at || ''),
      }));
    } catch (err) {
      console.error('SQLite list users error:', err);
    }
  }

  return Array.from(memoryUsers.values())
    .map((u) => ({ username: u.username, role: u.role, created_at: u.created_at }))
    .sort((a, b) => a.username.localeCompare(b.username));
}

export async function deleteUser(username: string): Promise<boolean> {
  const normalizedUsername = username.toLowerCase().trim();
  memoryUsers.delete(normalizedUsername);

  await runRedis(async (redis) => {
    await redis.del(`auth:user:${normalizedUsername}`);
    await redis.srem('auth:users', normalizedUsername);
  });

  const db = getSQLiteDb();
  if (db) {
    try {
      db.prepare('DELETE FROM users WHERE username = ?').run(normalizedUsername);
    } catch (err) {
      console.error('SQLite delete user error:', err);
    }
  }

  return true;
}

export type AccessRequest = {
  id: string;
  username: string;
  passwordHash?: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  requested_at: string;
};

const memoryAccessRequests: AccessRequest[] = [];

export async function createAccessRequest(
  username: string,
  passwordHash: string,
  reason: string
): Promise<Omit<AccessRequest, 'passwordHash'>> {
  const reqItem: AccessRequest = {
    id: crypto.randomUUID(),
    username: username.toLowerCase().trim(),
    passwordHash,
    reason: reason.trim().slice(0, 300),
    status: 'pending',
    requested_at: new Date().toISOString(),
  };

  memoryAccessRequests.unshift(reqItem);
  if (memoryAccessRequests.length > 50) memoryAccessRequests.pop();

  await runRedis(async (redis) => {
    await redis.lpush('auth:access_requests', JSON.stringify(reqItem));
    await redis.ltrim('auth:access_requests', 0, 49);
  });

  const db = getSQLiteDb();
  if (db) {
    try {
      db.prepare(
        'INSERT INTO access_requests (id, username, reason, status, requested_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        reqItem.id,
        reqItem.username,
        JSON.stringify({ reason: reqItem.reason, passwordHash }),
        reqItem.status,
        reqItem.requested_at
      );
    } catch (err) {
      console.error('SQLite create access request error:', err);
    }
  }

  return {
    id: reqItem.id,
    username: reqItem.username,
    reason: reqItem.reason,
    status: reqItem.status,
    requested_at: reqItem.requested_at,
  };
}

export async function listAccessRequests(): Promise<AccessRequest[]> {
  const redisRes = await runRedis(async (redis) => {
    const items = await redis.lrange('auth:access_requests', 0, 49);
    return items.map((s) => JSON.parse(s) as AccessRequest);
  });
  if (redisRes.ok && redisRes.value) {
    return redisRes.value;
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const rows = db.prepare('SELECT * FROM access_requests ORDER BY requested_at DESC LIMIT 50').all();
      return rows.map((r) => {
        let reasonText = String(r.reason || '');
        let passwordHash: string | undefined;
        try {
          const parsed = JSON.parse(reasonText) as { reason?: string; passwordHash?: string };
          if (parsed && typeof parsed === 'object') {
            reasonText = parsed.reason || '';
            passwordHash = parsed.passwordHash;
          }
        } catch {
          // Plain string reason
        }
        return {
          id: String(r.id),
          username: String(r.username),
          passwordHash,
          reason: reasonText,
          status: (r.status as AccessRequest['status']) || 'pending',
          requested_at: String(r.requested_at),
        };
      });
    } catch (err) {
      console.error('SQLite list access requests error:', err);
    }
  }

  return memoryAccessRequests;
}

export async function approveAccessRequest(id: string): Promise<PublicUser | null> {
  const all = await listAccessRequests();
  const target = all.find((r) => r.id === id);
  if (!target || !target.passwordHash) return null;

  const created = await upsertUser(target.username, target.passwordHash, 'user');
  await updateAccessRequestStatus(id, 'approved');
  return created;
}

export async function updateAccessRequestStatus(
  id: string,
  status: 'approved' | 'rejected'
): Promise<void> {
  const mem = memoryAccessRequests.find((r) => r.id === id);
  if (mem) mem.status = status;

  await runRedis(async (redis) => {
    const items = await redis.lrange('auth:access_requests', 0, 49);
    for (let i = 0; i < items.length; i++) {
      const parsed = JSON.parse(items[i]) as AccessRequest;
      if (parsed.id === id) {
        parsed.status = status;
        await redis.lset('auth:access_requests', i, JSON.stringify(parsed));
        break;
      }
    }
  });

  const db = getSQLiteDb();
  if (db) {
    try {
      db.prepare('UPDATE access_requests SET status = ? WHERE id = ?').run(status, id);
    } catch (err) {
      console.error('SQLite update access request error:', err);
    }
  }
}
