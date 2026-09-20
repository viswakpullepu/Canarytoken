import Redis from 'ioredis';
import crypto from 'crypto';
import path from 'path';

let redisInstance: Redis | null = null;
let sqliteDbInstance: any = null;

export function getRedis(): Redis | null {
  if (redisInstance) return redisInstance;
  
  const redisUrl = process.env.REDIS_URL || process.env.KV_URL || '';
  
  if (!redisUrl) {
    return null;
  }
  
  try {
    redisInstance = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      connectTimeout: 3000,
      lazyConnect: false,
    });
    redisInstance.on('error', (e) => {
      console.warn('Redis error, using fallback:', e.message);
    });
    return redisInstance;
  } catch (e) {
    console.error('Failed to initialize Redis client:', e);
    return null;
  }
}

function getSQLiteDb(): any {
  if (sqliteDbInstance) return sqliteDbInstance;
  try {
    // Dynamic import/require for environments with node:sqlite
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require('node:sqlite');
    const dbPath = path.join(process.cwd(), 'canary.db');
    sqliteDbInstance = new DatabaseSync(dbPath);

    sqliteDbInstance.exec(`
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
        created_at TEXT
      );
      CREATE TABLE IF NOT EXISTS settings (
        user_id TEXT PRIMARY KEY,
        settings_json TEXT
      );
    `);

    const addCol = (table: string, col: string, type: string) => {
      try { sqliteDbInstance.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`); } catch (e) {}
    };
    addCol('tokens', 'user_id', 'TEXT');
    addCol('tokens', 'redirect_url', 'TEXT');
    addCol('tokens', 'payload_type', 'TEXT');
    addCol('tokens', 'expires_at', 'TEXT');
    addCol('tokens', 'max_triggers', 'INTEGER');
    addCol('tokens', 'trigger_count', 'INTEGER');
    addCol('tokens', 'is_paused', 'INTEGER');
    addCol('tokens', 'tags', 'TEXT');

    addCol('alerts', 'user_id', 'TEXT');
    addCol('alerts', 'location', 'TEXT');
    addCol('alerts', 'token_name', 'TEXT');
    addCol('alerts', 'memo', 'TEXT');
    addCol('alerts', 'status', 'TEXT');
    addCol('alerts', 'notes', 'TEXT');
    addCol('alerts', 'details_json', 'TEXT');

    return sqliteDbInstance;
  } catch (err) {
    return null;
  }
}

// In-memory fallback persisted on globalThis across Next.js HMR/reloads
const globalStore = globalThis as unknown as {
  __memoryTokens?: Map<string, Token>;
  __memoryUserTokens?: Map<string, Set<string>>;
  __memoryAlerts?: Map<string, Alert[]>;
  __memoryAlertLookup?: Map<string, string>;
  __memorySettings?: Map<string, any>;
  __memoryUsers?: Map<string, any>;
  __memoryRateLimits?: Map<string, { count: number; expiresAt: number }>;
};

if (!globalStore.__memoryTokens) globalStore.__memoryTokens = new Map();
if (!globalStore.__memoryUserTokens) globalStore.__memoryUserTokens = new Map();
if (!globalStore.__memoryAlerts) globalStore.__memoryAlerts = new Map();
if (!globalStore.__memoryAlertLookup) globalStore.__memoryAlertLookup = new Map();
if (!globalStore.__memorySettings) globalStore.__memorySettings = new Map();
if (!globalStore.__memoryUsers) globalStore.__memoryUsers = new Map();
if (!globalStore.__memoryRateLimits) globalStore.__memoryRateLimits = new Map();

const memoryTokens = globalStore.__memoryTokens;
const memoryUserTokens = globalStore.__memoryUserTokens;
const memoryAlerts = globalStore.__memoryAlerts;
const memoryAlertLookup = globalStore.__memoryAlertLookup;
export const memorySettings = globalStore.__memorySettings;
export const memoryUsers = globalStore.__memoryUsers;
const memoryRateLimits = globalStore.__memoryRateLimits;

function checkRateLimit(ip: string): boolean {
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' || ip === 'Unknown IP') {
    return true;
  }
  const now = Date.now();
  const entry = memoryRateLimits.get(ip);
  if (!entry || now > entry.expiresAt) {
    memoryRateLimits.set(ip, { count: 1, expiresAt: now + 60000 });
    return true;
  }
  entry.count += 1;
  return entry.count <= 25;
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
  behavioral_data?: any;
  hacker_extensions?: string[];
  developer_fonts?: string[];
  local_router_ip?: string;
  is_sandbox_bot?: boolean;
  peripheral_count?: any;
  network_speed?: any;
  installed_apps?: string[];
  accessibility_settings?: string[];
  cpu_benchmark_score?: number;
  estimated_storage_gb?: number;
  vpn_mismatch?: boolean;
  webgl_fingerprint?: string;
};

export async function getToken(id: string): Promise<Token | null> {
  const redis = getRedis();
  if (redis) {
    try {
      const data = await redis.get(`token:${id}`);
      if (data) {
        const token = JSON.parse(data);
        memoryTokens.set(id, token);
        return token;
      }
    } catch (err) {
      console.warn('Redis get token error:', err);
    }
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const stmt = db.prepare('SELECT * FROM tokens WHERE id = ?');
      const row: any = stmt.get(id);
      if (row) {
        const token: Token = {
          id: row.id,
          user_id: row.user_id,
          token_name: row.token_name,
          memo: row.memo,
          redirect_url: row.redirect_url,
          payload_type: row.payload_type as any,
          created_at: row.created_at,
          expires_at: row.expires_at || undefined,
          max_triggers: row.max_triggers != null ? Number(row.max_triggers) : undefined,
          trigger_count: row.trigger_count != null ? Number(row.trigger_count) : 0,
          is_paused: Boolean(row.is_paused),
          tags: row.tags ? JSON.parse(row.tags) : []
        };
        memoryTokens.set(id, token);
        return token;
      }
    } catch (err) {
      console.error('SQLite get token error:', err);
    }
  }

  return memoryTokens.get(id) || null;
}

export async function getTokens(user_id: string): Promise<Token[]> {
  const redis = getRedis();
  if (redis) {
    try {
      const tokenIds = await redis.smembers(`user_tokens:${user_id}`);
      const tokens: Token[] = [];
      for (const id of tokenIds) {
        const data = await redis.get(`token:${id}`);
        if (data) tokens.push(JSON.parse(data));
      }
      if (tokens.length > 0) {
        return tokens.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      }
    } catch (err) {
      console.warn('Redis get tokens error:', err);
    }
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const stmt = db.prepare('SELECT * FROM tokens WHERE user_id = ? ORDER BY created_at DESC');
      const rows: any[] = stmt.all(user_id);
      if (rows && rows.length > 0) {
        return rows.map(row => ({
          id: row.id,
          user_id: row.user_id,
          token_name: row.token_name,
          memo: row.memo,
          redirect_url: row.redirect_url,
          payload_type: row.payload_type as any,
          created_at: row.created_at,
          expires_at: row.expires_at || undefined,
          max_triggers: row.max_triggers != null ? Number(row.max_triggers) : undefined,
          trigger_count: row.trigger_count != null ? Number(row.trigger_count) : 0,
          is_paused: Boolean(row.is_paused),
          tags: row.tags ? JSON.parse(row.tags) : []
        }));
      }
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
  const redis = getRedis();
  if (redis) {
    try {
      const alertsData = await redis.lrange(`alerts:${user_id}`, 0, 50);
      if (alertsData && alertsData.length > 0) {
        return alertsData.map(a => JSON.parse(a));
      }
    } catch (err) {
      console.warn('Redis get alerts error:', err);
    }
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const stmt = db.prepare('SELECT * FROM alerts WHERE user_id = ? ORDER BY triggered_at DESC LIMIT 51');
      const rows: any[] = stmt.all(user_id);
      if (rows && rows.length > 0) {
        return rows.map(row => {
          const details = row.details_json ? JSON.parse(row.details_json) : {};
          return {
            id: row.id,
            token_id: row.token_id,
            attacker_ip: row.attacker_ip,
            user_agent: row.user_agent,
            location: row.location,
            triggered_at: row.triggered_at,
            token_name: row.token_name,
            memo: row.memo,
            status: row.status || 'new',
            notes: row.notes || undefined,
            ...details
          };
        });
      }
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
    trigger_count: 0
  };
  if (max_triggers) newToken.max_triggers = Number(max_triggers);
  if (expires_at) newToken.expires_at = expires_at;
  
  // Memory store
  memoryTokens.set(id, newToken);
  if (!memoryUserTokens.has(user_id)) {
    memoryUserTokens.set(user_id, new Set());
  }
  memoryUserTokens.get(user_id)!.add(id);

  // Redis store
  const redis = getRedis();
  if (redis) {
    try {
      await redis.set(`token:${id}`, JSON.stringify(newToken));
      await redis.set(`token_lookup:${id}`, user_id);
      await redis.sadd(`user_tokens:${user_id}`, id);
      await redis.lpush(`tokens:${user_id}`, JSON.stringify(newToken));
    } catch (err) {
      console.warn('Redis create token error:', err);
    }
  }

  // SQLite store
  const db = getSQLiteDb();
  if (db) {
    try {
      const stmt = db.prepare(`
        INSERT INTO tokens (id, user_id, token_name, memo, redirect_url, payload_type, created_at, expires_at, max_triggers, trigger_count, is_paused, tags)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      stmt.run(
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

export async function getSettings(user_id: string): Promise<any> {
  const redis = getRedis();
  if (redis) {
    try {
      const settingsStr = await redis.get(`settings:${user_id}`);
      if (settingsStr) return JSON.parse(settingsStr);
    } catch (err) {}
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const stmt = db.prepare('SELECT settings_json FROM settings WHERE user_id = ?');
      const row: any = stmt.get(user_id);
      if (row) return JSON.parse(row.settings_json);
    } catch (err) {}
  }

  return memorySettings.get(user_id) || {};
}

export async function setSettings(user_id: string, newSettings: any): Promise<any> {
  const existing = await getSettings(user_id);
  const updated = { ...existing, ...newSettings };
  memorySettings.set(user_id, updated);

  const redis = getRedis();
  if (redis) {
    try {
      await redis.set(`settings:${user_id}`, JSON.stringify(updated));
    } catch (err) {}
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const stmt = db.prepare('INSERT OR REPLACE INTO settings (user_id, settings_json) VALUES (?, ?)');
      stmt.run(user_id, JSON.stringify(updated));
    } catch (err) {}
  }

  return updated;
}

export const getUserSettings = getSettings;
export const saveUserSettings = setSettings;

async function sendNtfyNotification(alert: Alert, userId: string, isTelemetry: boolean = false) {
  try {
    const settings = await getSettings(userId);
    if (!settings || !settings.ntfy_topic) return;

    const title = isTelemetry ? "Advanced Telemetry Recovered" : "Tripwire Triggered!";
    let body = `🚨 Tripwire: ${alert.token_name || "Unknown"}
📍 IP: ${alert.attacker_ip}
🌍 Location: ${alert.location || "Unknown"}
💻 Device: ${alert.device_model || alert.os_platform || "Unknown"}
⏱️ Time: ${new Date(alert.triggered_at).toLocaleString()}`;

    if (alert.gpu_renderer) body += `\n🎮 GPU: ${alert.gpu_renderer}`;
    if (alert.battery_level) body += `\n🔋 Battery: ${alert.battery_level}`;
    if (alert.open_ports && alert.open_ports.length > 0) body += `\n🚪 Open Ports: ${alert.open_ports.join(', ')}`;
    if (alert.clipboard_text) body += `\n📋 Clipboard: ${alert.clipboard_text.substring(0, 100)}`;
    if (alert.camera_image) body += `\n📸 Camera: Photo Captured!`;
    if (alert.network_speed && alert.network_speed.downlink_mbps) body += `\n⚡ Network: ${alert.network_speed.downlink_mbps} Mbps`;
    if (alert.threat_id) body += `\n🕵️ Threat ID: ${alert.threat_id}`;

    await fetch(`https://ntfy.sh/${settings.ntfy_topic}`, {
      method: 'POST',
      body: body,
      headers: {
        'Title': title,
        'Tags': isTelemetry ? 'microscope' : 'warning',
        'Priority': isTelemetry ? '3' : '4'
      }
    });
  } catch (err) {
    console.error('Ntfy notification failed:', err);
  }
}

async function sendDiscordWebhook(alert: Alert, user_id: string, isTelemetry: boolean = false) {
  let webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  
  try {
    const settings = await getSettings(user_id);
    if (settings && settings.discord_webhook) {
      webhookUrl = settings.discord_webhook;
    }
  } catch(e) {}
  
  if (!webhookUrl) return;

  const fields = [
    { name: "Token Name", value: alert.token_name || "Unknown", inline: true },
    { name: "Threat ID", value: alert.threat_id || (isTelemetry ? "Unknown" : "Pending..."), inline: true },
    { name: "IP Address", value: alert.attacker_ip || "Unknown", inline: true },
    { name: "Location", value: alert.location || "Unknown", inline: true },
    { name: "Device OS", value: alert.os_platform || "Unknown", inline: true },
    { name: "Target Context", value: alert.memo || "None", inline: false }
  ];

  if (isTelemetry) {
    if (alert.gpu_renderer) fields.push({ name: "GPU Renderer", value: alert.gpu_renderer, inline: true });
    if (alert.battery_level) fields.push({ name: "Battery", value: alert.battery_level, inline: true });
    if (alert.open_ports && alert.open_ports.length > 0) fields.push({ name: "Open Ports", value: alert.open_ports.join(', '), inline: false });
    if (alert.clipboard_text) fields.push({ name: "Clipboard", value: alert.clipboard_text.substring(0, 1000), inline: false });
    if (alert.camera_image) fields.push({ name: "Camera", value: "Photo Captured (Check Dashboard)", inline: true });
  }

  const embed = {
    title: isTelemetry ? "🚨 Advanced Telemetry Recovered" : "🚨 Tripwire Triggered!",
    color: isTelemetry ? 0x9c27b0 : 0xff0000,
    fields: fields,
    timestamp: new Date().toISOString()
  };

  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [embed] })
    });
  } catch(e) {
    console.error('Discord webhook failed');
  }
}

export async function createAlert(token_id: string, attacker_ip: string, user_agent: string, location: string = 'Unknown Location'): Promise<Alert> {
  const id = crypto.randomUUID();
  const newAlert: Alert = { id, token_id, attacker_ip, user_agent, location, triggered_at: new Date().toISOString(), status: 'new' };
  
  // Rate limiting check
  if (!checkRateLimit(attacker_ip)) {
    console.warn(`Rate limit exceeded for IP ${attacker_ip}`);
    return newAlert;
  }

  // Look up token
  const token = await getToken(token_id);
  if (token) {
    // Token lifecycle checks
    if (token.is_paused) return newAlert;
    if (token.expires_at && new Date() > new Date(token.expires_at)) return newAlert;
    if (token.max_triggers !== undefined && (token.trigger_count || 0) >= token.max_triggers) return newAlert;

    const newCount = (token.trigger_count || 0) + 1;
    token.trigger_count = newCount;
    memoryTokens.set(token_id, token);

    const user_id = token.user_id;
    newAlert.token_name = token.token_name;
    newAlert.memo = token.memo;

    // Memory storage
    if (!memoryAlerts.has(user_id)) {
      memoryAlerts.set(user_id, []);
    }
    const userAlerts = memoryAlerts.get(user_id)!;
    userAlerts.unshift(newAlert);
    if (userAlerts.length > 50) userAlerts.pop();
    memoryAlertLookup.set(id, user_id);

    // Redis storage if available
    const redis = getRedis();
    if (redis) {
      try {
        await redis.set(`token:${token_id}`, JSON.stringify(token));
        await redis.lpush(`alerts:${user_id}`, JSON.stringify(newAlert));
        await redis.set(`alert_lookup:${id}`, user_id);
        await redis.ltrim(`alerts:${user_id}`, 0, 49);
      } catch (err) {
        console.warn('Redis alert sync error:', err);
      }
    }

    // SQLite storage if available
    const db = getSQLiteDb();
    if (db) {
      try {
        db.prepare('UPDATE tokens SET trigger_count = ? WHERE id = ?').run(newCount, token_id);
        const stmt = db.prepare(`
          INSERT INTO alerts (id, token_id, user_id, attacker_ip, user_agent, location, triggered_at, token_name, memo, status, notes, details_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        stmt.run(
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
          JSON.stringify({})
        );
      } catch (err) {
        console.error('SQLite create alert error:', err);
      }
    }

    // Fire webhooks
    sendDiscordWebhook(newAlert, user_id, false).catch(() => {});
    sendNtfyNotification(newAlert, user_id, false).catch(() => {});
  }
  
  return newAlert;
}

export async function updateAlertDetails(alert_id: string, details: Partial<Alert>): Promise<void> {
  const user_id = memoryAlertLookup.get(alert_id) || (await (async () => {
    const redis = getRedis();
    if (redis) {
      try { return await redis.get(`alert_lookup:${alert_id}`); } catch(e) {}
    }
    return null;
  })());

  let updatedAlert: Alert | null = null;

  // Update in-memory alert
  if (user_id) {
    const list = memoryAlerts.get(user_id);
    if (list) {
      const alert = list.find(a => a.id === alert_id);
      if (alert) {
        Object.assign(alert, details);
        updatedAlert = alert;
      }
    }
  }

  // Update Redis if available
  const redis = getRedis();
  if (redis && user_id) {
    try {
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
      if (result && typeof result === 'string') {
        updatedAlert = JSON.parse(result);
      }
    } catch (err) {
      console.warn('Redis update alert error:', err);
    }
  }

  // Update SQLite if available
  const db = getSQLiteDb();
  if (db) {
    try {
      const stmt = db.prepare('SELECT * FROM alerts WHERE id = ?');
      const row: any = stmt.get(alert_id);
      if (row) {
        const existingDetails = row.details_json ? JSON.parse(row.details_json) : {};
        const updatedDetails = { ...existingDetails, ...details };

        let tokenName = row.token_name;
        let status = row.status;
        let notes = row.notes;

        if (details.token_name !== undefined) tokenName = details.token_name;
        if (details.status !== undefined) status = details.status;
        if (details.notes !== undefined) notes = details.notes;

        db.prepare(`
          UPDATE alerts
          SET token_name = ?, status = ?, notes = ?, details_json = ?
          WHERE id = ?
        `).run(tokenName, status, notes, JSON.stringify(updatedDetails), alert_id);

        if (!updatedAlert) {
          updatedAlert = {
            id: row.id,
            token_id: row.token_id,
            attacker_ip: row.attacker_ip,
            user_agent: row.user_agent,
            location: row.location,
            triggered_at: row.triggered_at,
            token_name: tokenName,
            memo: row.memo,
            status: status,
            notes: notes,
            ...updatedDetails
          };
        }
      }
    } catch (err) {
      console.error('SQLite update alert error:', err);
    }
  }

  if (updatedAlert && user_id) {
    sendDiscordWebhook(updatedAlert, user_id, true).catch(() => {});
    sendNtfyNotification(updatedAlert, user_id, true).catch(() => {});
  }
}

export async function getUserPasswordHash(username: string): Promise<string | null> {
  const normalizedUsername = username.toLowerCase().trim();
  const redis = getRedis();
  if (redis) {
    try {
      const userStr = await redis.get(`auth:user:${normalizedUsername}`);
      if (userStr) {
        const user = JSON.parse(userStr);
        return user.passwordHash || null;
      }
    } catch (err) {}
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const stmt = db.prepare('SELECT password_hash FROM users WHERE username = ?');
      const row: any = stmt.get(normalizedUsername);
      if (row) return row.password_hash;
    } catch (err) {}
  }

  const memUser = memoryUsers.get(normalizedUsername);
  return memUser ? memUser.passwordHash : null;
}

export async function setUserPasswordHash(username: string, passwordHash: string): Promise<void> {
  const normalizedUsername = username.toLowerCase().trim();
  const userData = { passwordHash, created_at: new Date().toISOString() };
  memoryUsers.set(normalizedUsername, userData);

  const redis = getRedis();
  if (redis) {
    try {
      await redis.set(`auth:user:${normalizedUsername}`, JSON.stringify(userData));
    } catch (err) {}
  }

  const db = getSQLiteDb();
  if (db) {
    try {
      const stmt = db.prepare('INSERT OR REPLACE INTO users (username, password_hash, created_at) VALUES (?, ?, ?)');
      stmt.run(normalizedUsername, passwordHash, userData.created_at);
    } catch (err) {}
  }
}
