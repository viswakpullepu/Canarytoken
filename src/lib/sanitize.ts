/**
 * Shared input/output sanitization helpers used across routes and UI exports.
 */

const ALLOWED_TELEMETRY_KEYS = new Set([
  'hardware_concurrency',
  'device_memory',
  'screen_resolution',
  'timezone',
  'language',
  'device_model',
  'os_platform',
  'gpu_renderer',
  'battery_level',
  'connection_type',
  'touch_points',
  'exact_lat',
  'exact_lon',
  'local_ip',
  'threat_id',
  'captured_credentials',
  'color_depth',
  'dark_mode',
  'referrer',
  'clipboard_text',
  'dwell_time_ms',
  'camera_image',
  'device_posture',
  'open_ports',
  'has_adblocker',
  'behavioral_data',
  'hacker_extensions',
  'developer_fonts',
  'local_router_ip',
  'is_sandbox_bot',
  'peripheral_count',
  'network_speed',
  'installed_apps',
  'accessibility_settings',
  'cpu_benchmark_score',
  'estimated_storage_gb',
  'vpn_mismatch',
  'webgl_fingerprint',
]);

/**
 * Sanitizes a user-supplied filename for safe Content-Disposition headers.
 */
export function sanitizeFilename(raw: unknown, fallback: string): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  const cleaned = value
    .replace(/[\r\n"\\/:*?<>|]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

/**
 * Normalizes and validates an HTTP/HTTPS URL, returning null if invalid or unsafe.
 */
export function normalizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Reject explicit non-HTTP(S) schemes before prepending https://
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Escapes HTML special characters to prevent XSS in generated HTML exports.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Filters client-submitted telemetry details to known forensic fields only,
 * preventing clients from overwriting server-assigned fields (id, attacker_ip, status, etc.).
 */
export function sanitizeTelemetryDetails(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const sanitized: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (ALLOWED_TELEMETRY_KEYS.has(key) && val !== undefined) {
      sanitized[key] = val;
    }
  }
  return sanitized;
}
