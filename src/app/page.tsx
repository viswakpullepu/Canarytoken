'use client';

import { useState, useEffect, useCallback } from 'react';
import { ShieldAlert, Plus, Copy, Check, Activity, Clock, Globe, Fingerprint, Zap, Radar, MapPin, Bot, Shield } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import ThreatMap from './components/ThreatMap';
import ThreatChart from './components/ThreatChart';
import { Alert } from '@/lib/storage';
import { escapeHtml } from '@/lib/sanitize';

import { signIn, signOut, useSession } from 'next-auth/react';

export const dynamic = 'force-dynamic';

export default function CanaryDashboard() {
  const { data: session, status } = useSession();
  const sessionUser = session?.user as { id?: string; role?: string } | undefined;
  const userId = sessionUser?.id || null;
  const userRole = sessionUser?.role === 'admin' ? 'admin' : 'user';
  const [tempUsername, setTempUsername] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [tempEmail, setTempEmail] = useState('');
  const [loginError, setLoginError] = useState('');
  const [accessRequestMsg, setAccessRequestMsg] = useState('');
  const [tokenName, setTokenName] = useState('');
  const [tokenMemo, setTokenMemo] = useState('');
  const [redirectUrl, setRedirectUrl] = useState('');
  const [payloadType, setPayloadType] = useState<'invisible' | 'redirect' | 'fake_login'>('invisible');
  const [maxTriggers, setMaxTriggers] = useState<string>('');
  const [expiresInDays, setExpiresInDays] = useState<string>('');
  const [tokenTags, setTokenTags] = useState('');
  const [generatedUrl, setGeneratedUrl] = useState('');
  const [generatedTokenName, setGeneratedTokenName] = useState('');
  const [copied, setCopied] = useState(false);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(false);
  const [pulse, setPulse] = useState(false);
  const [hideBots, setHideBots] = useState(true);
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [editingAlertId, setEditingAlertId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingNotes, setEditingNotes] = useState('');
  const [editingStatus, setEditingStatus] = useState<'new' | 'investigating' | 'resolved'>('new');
  const [showSettings, setShowSettings] = useState(false);
  const [discordWebhook, setDiscordWebhook] = useState('');
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [managedUsers, setManagedUsers] = useState<{ username: string; role: 'admin' | 'user'; created_at: string }[]>([]);
  const [accessRequests, setAccessRequests] = useState<{ id: string; username: string; reason: string; status: 'pending' | 'approved' | 'rejected'; requested_at: string }[]>([]);
  const [newUsername, setNewUsername] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'user' | 'admin'>('user');
  const [adminActionMsg, setAdminActionMsg] = useState('');
  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editUserPassword, setEditUserPassword] = useState('');
  const [editUserRole, setEditUserRole] = useState<'user' | 'admin'>('user');

  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/settings');
      if (!res.ok) return;
      const data = await res.json();
      if (data.discord_webhook) setDiscordWebhook(data.discord_webhook);
    } catch {
      // Ignore transient polling failures
    }
  }, []);

  const fetchAlerts = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await fetch('/api/admin');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setAlerts(data);
    } catch (err) {
      console.error('Error fetching alerts:', err);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    const loadInitial = async () => {
      await Promise.all([fetchAlerts(), fetchSettings()]);
    };
    void loadInitial();

    const interval = setInterval(() => {
      if (!active) return;
      void fetchAlerts();
      setPulse(true);
      setTimeout(() => {
        if (active) setPulse(false);
      }, 1000);
    }, 5000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [userId, fetchAlerts, fetchSettings]);

  const fetchUsers = useCallback(async () => {
    if (userRole !== 'admin') return;
    try {
      const res = await fetch('/api/admin/users');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.users)) setManagedUsers(data.users);
      if (Array.isArray(data.requests)) setAccessRequests(data.requests);
    } catch {
      // Ignore transient fetch errors
    }
  }, [userRole]);

  const handleRequestAction = async (id: string, action: 'approve' | 'reject') => {
    setAdminActionMsg('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'approve' ? { approveRequestId: id } : { rejectRequestId: id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAdminActionMsg(data.error || 'Action failed.');
        return;
      }
      setAdminActionMsg(action === 'approve' ? `Approved "${data.user.username}".` : 'Request rejected.');
      fetchUsers();
    } catch {
      setAdminActionMsg('Action failed.');
    }
  };

  const handleAllotUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminActionMsg('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: newUsername, password: newUserPassword, role: newUserRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAdminActionMsg(data.error || 'Failed to allot user.');
        return;
      }
      setNewUsername('');
      setNewUserPassword('');
      setNewUserRole('user');
      setAdminActionMsg(`User "${data.user.username}" allotted.`);
      fetchUsers();
    } catch {
      setAdminActionMsg('Failed to allot user.');
    }
  };

  const handleSaveUserEdit = async (username: string) => {
    setAdminActionMsg('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password: editUserPassword || undefined,
          role: editUserRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAdminActionMsg(data.error || 'Failed to update user.');
        return;
      }
      setEditingUser(null);
      setEditUserPassword('');
      setAdminActionMsg(`Updated "${username}".`);
      fetchUsers();
    } catch {
      setAdminActionMsg('Failed to update user.');
    }
  };

  const handleDeleteUser = async (username: string) => {
    setAdminActionMsg('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAdminActionMsg(data.error || 'Failed to delete user.');
        return;
      }
      setAdminActionMsg(`Removed "${username}".`);
      fetchUsers();
    } catch {
      setAdminActionMsg('Failed to delete user.');
    }
  };

  const saveSettings = async () => {
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ discord_webhook: discordWebhook }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Failed to save settings.');
        return;
      }
      setShowSettings(false);
    } catch {
      alert('Failed to save settings.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempUsername.trim() || !tempPassword.trim()) return;
    setLoading(true);
    setLoginError('');
    setAccessRequestMsg('');
    try {
      const res = await signIn('credentials', {
        username: tempUsername,
        password: tempPassword,
        redirect: false,
      });
      if (res?.error) {
        setLoginError(res.error);
      }
    } catch {
      setLoginError('Authentication request failed.');
    }
    setLoading(false);
  };

  const handleRequestAccess = async () => {
    if (!tempUsername.trim() || !tempPassword.trim()) {
      setLoginError('Enter your desired username and password first.');
      return;
    }
    setLoading(true);
    setLoginError('');
    setAccessRequestMsg('');
    try {
      const res = await fetch('/api/access-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: tempUsername,
          password: tempPassword,
          reason: tempEmail.trim() ? `Email: ${tempEmail.trim()}` : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'Failed to submit access request.');
      } else {
        setAccessRequestMsg(`Access request sent for "${data.request.username}". Wait for admin approval.`);
        setTempUsername('');
        setTempPassword('');
        setTempEmail('');
      }
    } catch {
      setLoginError('Failed to submit access request.');
    }
    setLoading(false);
  };

  const handleLogout = () => {
    signOut({ redirect: false });
    setAlerts([]);
    setGeneratedUrl('');
    setGeneratedTokenName('');
  };

  const handleGenerateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    setLoading(true);
    setGeneratedUrl('');

    try {
      const parsedDays = expiresInDays ? parseInt(expiresInDays, 10) : NaN;
      const parsedMaxTriggers = maxTriggers ? parseInt(maxTriggers, 10) : NaN;

      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token_name: tokenName,
          memo: tokenMemo,
          redirect_url: redirectUrl,
          payload_type: payloadType,
          max_triggers: !Number.isNaN(parsedMaxTriggers) ? parsedMaxTriggers : undefined,
          expires_at: !Number.isNaN(parsedDays) && parsedDays > 0
            ? new Date(Date.now() + parsedDays * 24 * 60 * 60 * 1000).toISOString()
            : undefined,
          tags: tokenTags.split(',').map((t) => t.trim()).filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate token');

      const url = `${window.location.origin}/file/${data.id}`;
      setGeneratedUrl(url);
      setGeneratedTokenName(data.token_name || tokenName.trim());
      setTokenName('');
      setTokenMemo('');
      setRedirectUrl('');
      setMaxTriggers('');
      setExpiresInDays('');
      setTokenTags('');
    } catch (err) {
      console.error('Error generating token:', err);
      alert((err as Error)?.message || 'Failed to generate token.');
    }
    setLoading(false);
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(generatedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadDecoy = async (
    endpoint: string,
    defaultBaseName: string,
    extension: string,
    errorLabel: string,
    includeTokenName = true
  ) => {
    if (!generatedUrl) return;
    try {
      const tokenId = generatedUrl.split('/').pop();
      const baseName = generatedTokenName || defaultBaseName;
      const body: Record<string, unknown> = {
        token_id: tokenId,
        host: window.location.origin,
      };
      if (includeTokenName) {
        body.token_name = baseName;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || errorLabel);
      }

      const blob = await res.blob();
      triggerBlobDownload(blob, `${baseName}${extension}`);
    } catch (e) {
      console.error(e);
      alert((e as Error)?.message || errorLabel);
    }
  };

  const downloadCSV = () => {
    if (alerts.length === 0) return;

    const headers = [
      'Timestamp', 'Token Name', 'Threat ID', 'Attacker IP', 'Location', 'User Agent',
      'OS', 'Device Model', 'GPU', 'CPU Cores', 'RAM (GB)', 'Battery', 'Network',
    ];

    const rows = alerts.map((a) => [
      new Date(a.triggered_at).toISOString(),
      `"${(a.token_name || '').replace(/"/g, '""')}"`,
      a.threat_id || '',
      a.attacker_ip,
      `"${(a.location || '').replace(/"/g, '""')}"`,
      `"${(a.user_agent || '').replace(/"/g, '""')}"`,
      a.os_platform || '',
      a.device_model || '',
      `"${(a.gpu_renderer || '').replace(/"/g, '""')}"`,
      a.hardware_concurrency || '',
      a.device_memory || '',
      a.battery_level || '',
      a.connection_type || '',
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, `intrusion_logs_${Date.now()}.csv`);
  };

  const downloadReport = () => {
    if (alerts.length === 0) return;

    let htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>SYSTEM.ROOT // THREAT DOSSIER</title>
        <style>
          body { background-color: #050505; color: #0f0; font-family: monospace; padding: 40px; margin: 0; }
          .header { border-bottom: 2px solid #0f0; padding-bottom: 20px; margin-bottom: 30px; }
          .header h1 { margin: 0; font-size: 24px; text-shadow: 0 0 5px #0f0; }
          .alert-card { border: 1px solid #003300; background: #000a00; padding: 20px; margin-bottom: 30px; border-radius: 5px; }
          .alert-card h2 { color: #f00; margin-top: 0; font-size: 18px; border-bottom: 1px dashed #f00; padding-bottom: 5px; }
          .image-box { border: 1px solid #0f0; padding: 5px; background: #000; display: inline-block; margin-top: 15px; }
          .image-box img { max-width: 400px; display: block; }
          table { width: 100%; text-align: left; border-collapse: collapse; margin-top: 15px; }
          th { border: 1px solid #003300; padding: 8px; color: #0f0; background: #001a00; width: 150px; }
          td { border: 1px solid #003300; padding: 8px; color: #fff; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>SYSTEM.ROOT // OFFLINE THREAT DOSSIER</h1>
          <p>EXPORT TIMESTAMP: ${escapeHtml(new Date().toISOString())}</p>
          <p>TOTAL THREATS LOGGED: ${alerts.length}</p>
        </div>
    `;

    alerts.forEach((a) => {
      const safeImage = typeof a.camera_image === 'string' && a.camera_image.startsWith('data:image/')
        ? escapeHtml(a.camera_image)
        : '';

      htmlContent += `
        <div class="alert-card">
          <h2>TARGET ID: ${escapeHtml(a.threat_id || 'UNKNOWN')}</h2>
          <table>
            <tr><th>Timestamp</th><td>${escapeHtml(new Date(a.triggered_at).toLocaleString())}</td></tr>
            <tr><th>Token Name</th><td>${escapeHtml(a.token_name || 'N/A')}</td></tr>
            <tr><th>IP Address</th><td>${escapeHtml(a.attacker_ip)} ${a.local_ip ? `(LAN: ${escapeHtml(a.local_ip)})` : ''}</td></tr>
            <tr><th>Location</th><td>${escapeHtml(a.location || 'N/A')} ${a.exact_lat !== undefined && a.exact_lon !== undefined ? `[GPS: ${escapeHtml(a.exact_lat)}, ${escapeHtml(a.exact_lon)}]` : ''}</td></tr>
            <tr><th>Device Info</th><td>${escapeHtml(a.os_platform || '')} // ${escapeHtml(a.device_model || '')}</td></tr>
            <tr><th>Browser</th><td>${escapeHtml(a.user_agent || '')}</td></tr>
            <tr><th>GPU Render</th><td>${escapeHtml(a.gpu_renderer || 'N/A')}</td></tr>
            <tr><th>Open Ports</th><td>${a.open_ports ? escapeHtml(a.open_ports.join(', ')) : 'None detected'}</td></tr>
            <tr><th>Apps Detected</th><td>${a.installed_apps ? escapeHtml(a.installed_apps.join(', ')) : 'None detected'}</td></tr>
            ${a.captured_credentials ? `<tr><th>Credentials</th><td>${escapeHtml(a.captured_credentials)}</td></tr>` : ''}
            ${a.notes ? `<tr><th>Notes</th><td>${escapeHtml(a.notes)}</td></tr>` : ''}
          </table>
          ${safeImage ? `
            <div class="image-box">
              <div style="font-size: 10px; margin-bottom: 5px;">COVERT_CAPTURE.JPG</div>
              <img src="${safeImage}" alt="Captured Target" />
            </div>
          ` : ''}
        </div>
      `;
    });

    htmlContent += '</body></html>';

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8;' });
    triggerBlobDownload(blob, `threat_dossier_${Date.now()}.html`);
  };

  if (status === 'loading') {
    return <div className="min-h-screen bg-black flex items-center justify-center text-cyan-500 font-mono">Initializing System...</div>;
  }

  if (!userId) {
    return (
      <div className="min-h-screen bg-transparent text-[#0f0] flex items-center justify-center p-6 relative overflow-hidden">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-black/80 border border-[#0f0]/50 p-10 rounded-none shadow-[0_0_15px_rgba(0,255,0,0.2)] max-w-md w-full relative z-10"
        >
          <div className="flex justify-center mb-6">
            <div className="bg-gradient-to-br from-cyan-400 to-indigo-600 p-3 rounded-2xl shadow-lg shadow-cyan-500/20">
              <Radar className="w-8 h-8 text-white" />
            </div>
          </div>
          <h2 className="text-2xl font-bold text-center mb-2 font-mono glitch-hover">SYSTEM.ROOT_LOGIN</h2>
          <p className="text-neutral-400 text-sm text-center mb-8">Authorized operator sign-in only. Accounts are provisioned by an administrator.</p>

          {loginError && (
            <div className="mb-4 p-3 bg-red-500/10 border border-red-500/40 text-red-400 text-xs font-mono text-center">
              {loginError}
            </div>
          )}
          {accessRequestMsg && (
            <div className="mb-4 p-3 bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-xs font-mono text-center">
              {accessRequestMsg}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-6">
            <div className="relative group">
              <input
                type="text"
                required
                value={tempUsername}
                onChange={(e) => { setTempUsername(e.target.value); setLoginError(''); }}
                placeholder="Username"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-5 py-4 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 text-white transition-all shadow-inner group-hover:border-white/20 mb-4"
              />
              <input
                type="password"
                required
                value={tempPassword}
                onChange={(e) => { setTempPassword(e.target.value); setLoginError(''); }}
                placeholder="Password"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-5 py-4 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 text-white transition-all shadow-inner group-hover:border-white/20 mb-4"
              />
              <input
                type="email"
                value={tempEmail}
                onChange={(e) => { setTempEmail(e.target.value); setLoginError(''); }}
                placeholder="Email (for Request Access)"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-5 py-4 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 text-white transition-all shadow-inner group-hover:border-white/20"
              />
              <div className="absolute inset-0 border border-cyan-500/0 rounded-xl pointer-events-none group-focus-within:border-cyan-500/50 transition-colors duration-300"></div>
            </div>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={loading}
              className="w-full relative overflow-hidden bg-white/5 border border-white/10 text-white font-bold py-4 px-4 rounded-xl transition-all duration-300 shadow-[0_0_20px_rgba(6,182,212,0.1)] hover:shadow-[0_0_40px_rgba(6,182,212,0.4)] group disabled:opacity-60"
            >
              <div className="absolute inset-0 w-full h-full bg-gradient-to-r from-cyan-600/30 to-indigo-600/30 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
              <span className="relative flex items-center justify-center gap-2 tracking-wide font-mono uppercase glitch-hover">
                {loading ? 'Authenticating...' : 'Initialize Secure Session'}
              </span>
            </motion.button>
            <button
              type="button"
              disabled={loading}
              onClick={handleRequestAccess}
              className="w-full bg-cyan-500/10 border border-cyan-500/30 hover:bg-cyan-500/20 text-cyan-300 font-semibold py-3 px-4 rounded-xl text-xs tracking-wider font-mono uppercase transition-colors disabled:opacity-60"
            >
              Request Access
            </button>
          </form>
          <p className="text-xs text-neutral-400 text-center mt-6">
            If you want access to this tool, communicate with{' '}
            <a
              href="https://vishwak.tech"
              target="_blank"
              rel="noopener noreferrer"
              className="text-cyan-400 hover:text-cyan-300 transition-colors underline decoration-cyan-500/30 underline-offset-4 hover:decoration-cyan-400"
            >
              Vishwak Naidu
            </a>
            .
          </p>
        </motion.div>
      </div>
    );
  }

  const isBot = (userAgent: string) => {
    if (!userAgent) return false;
    const ua = userAgent.toLowerCase();
    return ua.includes('bot') ||
      ua.includes('crawler') ||
      ua.includes('spider') ||
      ua.includes('facebookexternalhit') ||
      ua.includes('whatsapp') ||
      ua.includes('slack') ||
      ua.includes('discord');
  };

  const filteredAlertsByBot = hideBots ? alerts.filter((a) => !isBot(a.user_agent)) : alerts;
  const allTags = Array.from(new Set(alerts.flatMap((a) => a.tags || [])));

  const filteredAlerts = activeTagFilter
    ? filteredAlertsByBot.filter(
        (a) =>
          a.tags?.some((t) => t.toLowerCase() === activeTagFilter.toLowerCase()) ||
          a.token_name?.toLowerCase().includes(activeTagFilter.toLowerCase()) ||
          a.memo?.toLowerCase().includes(activeTagFilter.toLowerCase())
      )
    : filteredAlertsByBot;

  const handleUpdateAlertState = async (
    alertId: string,
    statusVal?: 'new' | 'investigating' | 'resolved',
    notes?: string,
    newTokenName?: string
  ) => {
    try {
      const res = await fetch(`/api/admin/alert/${alertId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: statusVal,
          notes,
          token_name: newTokenName?.trim() || undefined,
        }),
      });
      if (res.ok) {
        setEditingAlertId(null);
        fetchAlerts();
      }
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="min-h-screen bg-transparent text-[#0f0] font-mono selection:bg-green-500/30 overflow-hidden relative">
      <AnimatePresence>
        {showAdminPanel && userRole === 'admin' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ scale: 0.95, y: 16 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 16 }}
              className="bg-[#000500] border border-[#0f0]/40 w-full max-w-2xl p-6 relative overflow-hidden font-mono max-h-[85vh] flex flex-col"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-cyan-500 to-[#0f0]"></div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-bold text-[#0f0] uppercase tracking-widest">Admin Panel // Users</h3>
                <button
                  onClick={() => setShowAdminPanel(false)}
                  className="px-3 py-1 text-xs font-bold text-neutral-400 hover:text-white border border-neutral-700 rounded"
                >
                  CLOSE
                </button>
              </div>

              {adminActionMsg && (
                <div className="mb-4 p-2.5 bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs">
                  {adminActionMsg}
                </div>
              )}

              <form onSubmit={handleAllotUser} className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-6 pb-6 border-b border-white/10">
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="New username"
                  className="bg-black/50 border border-white/15 rounded px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#0f0]"
                />
                <input
                  type="password"
                  required
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Password (min 4)"
                  className="bg-black/50 border border-white/15 rounded px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#0f0]"
                />
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as 'user' | 'admin')}
                  className="bg-black/50 border border-white/15 rounded px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#0f0]"
                >
                  <option value="user">Role: User</option>
                  <option value="admin">Role: Admin</option>
                </select>
                <button
                  type="submit"
                  className="bg-[#0f0] hover:bg-[#0c0] text-black font-bold text-xs py-2 px-3 rounded transition-colors uppercase"
                >
                  Allot User
                </button>
              </form>

              {accessRequests.some((r) => r.status === 'pending') && (
                <div className="mb-5 pb-4 border-b border-white/10">
                  <h4 className="text-xs font-bold text-amber-300 uppercase tracking-wider mb-2">Pending Access Requests</h4>
                  <div className="space-y-2 max-h-36 overflow-y-auto pr-1 custom-scrollbar">
                    {accessRequests
                      .filter((r) => r.status === 'pending')
                      .map((r) => (
                        <div key={r.id} className="bg-amber-500/5 border border-amber-500/30 p-2.5 flex items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold text-white">{r.username}</span>
                            {r.reason && <p className="text-[11px] text-cyan-300">{r.reason}</p>}
                            <p className="text-[10px] text-neutral-400">{new Date(r.requested_at).toLocaleString()}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleRequestAction(r.id, 'approve')}
                              className="px-2.5 py-1 text-[10px] font-bold bg-[#0f0] text-black rounded"
                            >
                              APPROVE
                            </button>
                            <button
                              onClick={() => handleRequestAction(r.id, 'reject')}
                              className="px-2.5 py-1 text-[10px] text-red-400 border border-red-500/30 rounded"
                            >
                              REJECT
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <div className="overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {managedUsers.map((u) => (
                  <div key={u.username} className="bg-black/50 border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{u.username}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded border uppercase ${u.role === 'admin' ? 'bg-amber-500/10 border-amber-500/40 text-amber-300' : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'}`}>
                          {u.role}
                        </span>
                      </div>
                      <p className="text-[10px] text-neutral-500 mt-0.5">Added {new Date(u.created_at).toLocaleDateString()}</p>
                    </div>

                    {editingUser === u.username ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="password"
                          value={editUserPassword}
                          onChange={(e) => setEditUserPassword(e.target.value)}
                          placeholder="New password (optional)"
                          className="bg-black border border-[#0f0]/40 px-2 py-1 text-xs text-white rounded w-40"
                        />
                        <select
                          value={editUserRole}
                          onChange={(e) => setEditUserRole(e.target.value as 'user' | 'admin')}
                          className="bg-black border border-[#0f0]/40 px-2 py-1 text-xs text-white rounded"
                        >
                          <option value="user">user</option>
                          <option value="admin">admin</option>
                        </select>
                        <button
                          onClick={() => handleSaveUserEdit(u.username)}
                          className="px-2.5 py-1 text-[10px] font-bold bg-[#0f0] text-black rounded"
                        >
                          SAVE
                        </button>
                        <button
                          onClick={() => { setEditingUser(null); setEditUserPassword(''); }}
                          className="px-2.5 py-1 text-[10px] text-neutral-400 border border-neutral-700 rounded"
                        >
                          CANCEL
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setEditingUser(u.username);
                            setEditUserRole(u.role);
                            setEditUserPassword('');
                          }}
                          className="px-2.5 py-1 text-[10px] text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/10 rounded"
                        >
                          EDIT
                        </button>
                        {u.username !== userId && (
                          <button
                            onClick={() => handleDeleteUser(u.username)}
                            className="px-2.5 py-1 text-[10px] text-red-400 border border-red-500/30 hover:bg-red-500/10 rounded"
                          >
                            DELETE
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}

        {showSettings && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-[#000500] border border-[#0f0]/30 w-full max-w-md p-6 relative overflow-hidden font-mono"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-cyan-500 to-indigo-500"></div>
              <h3 className="text-xl font-bold text-[#0f0] mb-4 uppercase tracking-widest">System Settings</h3>

              <div className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider mb-2 block">Discord Webhook URL</label>
                  <input
                    type="password"
                    value={discordWebhook}
                    onChange={(e) => setDiscordWebhook(e.target.value)}
                    placeholder="https://discord.com/api/webhooks/..."
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#0f0]/50 text-sm text-white"
                  />
                  <p className="text-[10px] text-neutral-500 mt-1">Get instant silent alerts in your Discord server.</p>
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-8">
                <button onClick={() => setShowSettings(false)} className="px-4 py-2 text-xs font-bold text-neutral-400 hover:text-white border border-neutral-600 rounded">CANCEL</button>
                <button onClick={saveSettings} className="px-4 py-2 text-xs font-bold text-black bg-[#0f0] hover:bg-[#0c0] rounded transition-colors">SAVE CONFIG</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dynamic Animated Background Effects */}
      <motion.div
        animate={{ scale: [1, 1.1, 1], opacity: [0.1, 0.2, 0.1] }}
        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-[#0f0]/10 rounded-full blur-[120px] pointer-events-none"
      />
      <motion.div
        animate={{ scale: [1, 1.2, 1], opacity: [0.1, 0.2, 0.1] }}
        transition={{ duration: 15, repeat: Infinity, ease: 'easeInOut', delay: 2 }}
        className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-cyan-600/20 rounded-full blur-[120px] pointer-events-none"
      />

      <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-12 relative z-10 flex flex-col min-h-screen">
        <div className="space-y-8 lg:space-y-10 flex-grow">
          {/* Header */}
          <motion.header
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-8 border-b border-white/5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="relative self-start sm:self-auto">
                <div className="absolute inset-0 bg-cyan-500 blur-xl opacity-20 rounded-full"></div>
                <div className="bg-gradient-to-br from-cyan-400 to-indigo-600 p-3 rounded-2xl shadow-lg shadow-cyan-500/20 relative border border-white/10">
                  <Radar className={`w-8 h-8 text-white ${pulse ? 'animate-ping duration-1000' : ''}`} />
                </div>
              </div>
              <div>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-white via-neutral-200 to-neutral-400">
                  Active Defense
                </h1>
                <div className="flex items-center gap-2 mt-1">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                  </span>
                  <p className="text-emerald-500/90 text-xs sm:text-sm font-medium uppercase tracking-widest flex items-center">
                    System Online <span className="mx-1.5 text-neutral-600">&bull;</span> <span className="text-neutral-400 truncate max-w-[150px] inline-block align-bottom">{userId.split('-')[0]}</span>
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4 self-start md:self-auto w-full md:w-auto">
              <motion.div
                whileHover={{ scale: 1.05 }}
                className="flex items-center gap-3 bg-white/5 backdrop-blur-md border border-white/5 px-4 py-2 rounded-full shadow-inner flex-1 md:flex-none justify-center"
              >
                <Activity className="w-4 h-4 text-cyan-400" />
                <span className="text-sm font-medium text-neutral-300">
                  <span className="hidden sm:inline">Monitoring </span>
                  <span className="text-white font-bold">{filteredAlerts.length}</span>{' '}
                  <span className="sm:hidden">Alerts</span>
                  <span className="hidden sm:inline">Triggers</span>
                </span>
              </motion.div>
              {userRole === 'admin' && (
                <button
                  onClick={() => {
                    setShowAdminPanel(true);
                    setAdminActionMsg('');
                    void fetchUsers();
                  }}
                  className="text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 px-3 py-1.5 rounded-full transition-colors"
                >
                  Admin Panel
                </button>
              )}
              <button onClick={() => setShowSettings(true)} className="text-neutral-400 hover:text-white transition-colors" title="Settings">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              </button>
              <button onClick={handleLogout} className="text-sm text-neutral-500 hover:text-white transition-colors">Logout</button>
            </div>
          </motion.header>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 lg:gap-10 pb-12">
            {/* Token Generator Section */}
            <motion.div
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.2, ease: 'easeOut' }}
              className="xl:col-span-4 space-y-6"
            >
              <div className="bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden group hover:border-white/20 transition-colors duration-500">
                <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"></div>

                <h2 className="text-xl sm:text-2xl font-bold text-white mb-6 flex items-center gap-3">
                  <div className="bg-cyan-500/20 p-2 rounded-lg text-cyan-400">
                    <Zap className="w-5 h-5" />
                  </div>
                  Deploy Trap
                </h2>

                <form onSubmit={handleGenerateToken} className="space-y-5 relative z-10">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider ml-1">Asset Target Name</label>
                    <input
                      type="text"
                      required
                      value={tokenName}
                      onChange={(e) => setTokenName(e.target.value)}
                      placeholder="e.g., aws_production_keys.txt"
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-5 py-3.5 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 text-sm placeholder:text-neutral-600 transition-all shadow-inner text-white"
                    />
                  </div>

                  <div className="space-y-4 sm:space-y-6">
                    <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider ml-1">Deployment Location / Memo</label>
                    <input
                      type="text"
                      value={tokenMemo}
                      onChange={(e) => setTokenMemo(e.target.value)}
                      placeholder="e.g., S3 Bucket root directory"
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-5 py-3.5 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 text-sm placeholder:text-neutral-600 transition-all shadow-inner text-white"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider ml-1">Payload Type</label>
                    <select
                      value={payloadType}
                      onChange={(e) => setPayloadType(e.target.value as 'invisible' | 'redirect' | 'fake_login')}
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-5 py-3.5 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 text-sm transition-all shadow-inner text-white appearance-none"
                    >
                      <option value="invisible">Invisible Tracker (1x1 Pixel / Decoy)</option>
                      <option value="redirect">Invisible Tracker + Redirect</option>
                      <option value="fake_login">Fake Corporate IT Login Portal</option>
                    </select>
                  </div>

                  {payloadType === 'redirect' && (
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider ml-1">Redirect URL</label>
                      <input
                        type="url"
                        required
                        value={redirectUrl}
                        onChange={(e) => setRedirectUrl(e.target.value)}
                        placeholder="e.g., https://google.com"
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-5 py-3.5 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 text-sm placeholder:text-neutral-600 transition-all shadow-inner text-white"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider ml-1">Max Triggers</label>
                      <input
                        type="number"
                        min="1"
                        value={maxTriggers}
                        onChange={(e) => setMaxTriggers(e.target.value)}
                        placeholder="Unlimited"
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-5 py-3.5 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 text-sm placeholder:text-neutral-600 transition-all shadow-inner text-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider ml-1">Days to Live</label>
                      <input
                        type="number"
                        min="1"
                        value={expiresInDays}
                        onChange={(e) => setExpiresInDays(e.target.value)}
                        placeholder="Never expire"
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-5 py-3.5 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 text-sm placeholder:text-neutral-600 transition-all shadow-inner text-white"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider ml-1">Tags (Comma separated)</label>
                    <input
                      type="text"
                      value={tokenTags}
                      onChange={(e) => setTokenTags(e.target.value)}
                      placeholder="e.g., prod, database, external"
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-5 py-3.5 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 text-sm placeholder:text-neutral-600 transition-all shadow-inner text-white"
                    />
                  </div>

                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={loading}
                    className="w-full relative overflow-hidden bg-white/5 border border-white/10 hover:border-cyan-500/50 text-white font-semibold py-3.5 px-4 rounded-xl transition-colors duration-300 mt-4 shadow-[0_0_20px_rgba(6,182,212,0.1)] hover:shadow-[0_0_30px_rgba(6,182,212,0.3)]"
                  >
                    <div className="absolute inset-0 w-full h-full bg-gradient-to-r from-cyan-600/20 to-indigo-600/20 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                    <span className="relative flex items-center justify-center gap-2">
                      {loading ? (
                        <span className="animate-pulse">Generating Payload...</span>
                      ) : (
                        <>
                          <Plus className="w-5 h-5 text-cyan-400" />
                          Create Canary URL
                        </>
                      )}
                    </span>
                  </motion.button>
                </form>

                <AnimatePresence>
                  {generatedUrl && (
                    <motion.div
                      initial={{ opacity: 0, height: 0, marginTop: 0 }}
                      animate={{ opacity: 1, height: 'auto', marginTop: 32 }}
                      exit={{ opacity: 0, height: 0, marginTop: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="p-4 sm:p-5 bg-cyan-950/30 border border-cyan-500/30 rounded-2xl relative shadow-[0_0_15px_rgba(6,182,212,0.15)]">
                        <div className="absolute top-0 right-0 p-2">
                          <span className="flex h-3 w-3 relative">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-3 w-3 bg-cyan-500"></span>
                          </span>
                        </div>
                        <p className="text-[10px] text-cyan-400 mb-2 font-bold uppercase tracking-widest flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5" /> Payload Ready
                        </p>
                        <div className="flex items-center gap-2 bg-black/60 p-1.5 rounded-xl border border-white/5">
                          <code className="text-[10px] sm:text-xs text-cyan-100 px-3 py-2 flex-1 overflow-x-auto whitespace-nowrap custom-scrollbar">
                            {generatedUrl}
                          </code>
                          <button
                            onClick={copyToClipboard}
                            className={`p-2 sm:p-2.5 rounded-lg transition-all duration-300 flex items-center justify-center ${copied ? 'bg-emerald-500 text-white' : 'bg-white/5 text-cyan-400 hover:bg-cyan-500/20 hover:text-cyan-300'}`}
                            title="Copy URL"
                          >
                            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          </button>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-4">
                          <button
                            onClick={() => downloadDecoy('/api/v1/generate-docx', 'confidential_document', '.docx', 'Failed to generate DOCX')}
                            className="flex-1 bg-cyan-500/10 border border-cyan-500/30 hover:bg-cyan-500/20 text-cyan-400 font-medium py-2 rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                          >
                            <span className="font-bold">.DOCX</span> Decoy
                          </button>
                          <button
                            onClick={() => downloadDecoy('/api/v1/generate-pdf', 'confidential', '.pdf', 'Failed to generate PDF')}
                            className="flex-1 bg-red-500/10 border border-red-500/30 hover:bg-red-500/20 text-red-400 font-medium py-2 rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                          >
                            <span className="font-bold">.PDF</span> Decoy
                          </button>
                          <button
                            onClick={() => downloadDecoy('/api/v1/generate-sql', 'production_backup', '.sql', 'Failed to generate SQL')}
                            className="flex-1 bg-blue-500/10 border border-blue-500/30 hover:bg-blue-500/20 text-blue-400 font-medium py-2 rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                          >
                            <span className="font-bold">.SQL</span> Dump
                          </button>
                          <button
                            onClick={() => downloadDecoy('/api/v1/generate-aws', 'credentials', '', 'Failed to generate AWS Decoy', false)}
                            className="flex-1 bg-orange-500/10 border border-orange-500/30 hover:bg-orange-500/20 text-orange-400 font-medium py-2 rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                          >
                            <span className="font-bold">AWS</span> Keys
                          </button>
                          <button
                            onClick={() => downloadDecoy('/api/v1/generate-kubeconfig', 'kubeconfig', '.yaml', 'Failed to generate Kubeconfig Decoy')}
                            className="flex-1 bg-purple-500/10 border border-purple-500/30 hover:bg-purple-500/20 text-purple-400 font-medium py-2 rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                          >
                            <span className="font-bold">Kube</span> Config
                          </button>
                        </div>
                        <p className="text-[10px] sm:text-[11px] text-cyan-500/60 mt-3 font-medium text-center">Embed this invisible tripwire in your documents, emails, or servers.</p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>

            {/* Incident Log Section */}
            <motion.div
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.4, ease: 'easeOut' }}
              className="xl:col-span-8 flex flex-col"
            >
              <ThreatChart alerts={filteredAlerts} />
              <ThreatMap alerts={filteredAlerts} />

              <div className="bg-black/80 border border-[#0f0]/30 rounded-none p-6 sm:p-8 shadow-[0_0_15px_rgba(0,255,0,0.1)] flex-1 flex flex-col relative min-h-[500px]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-4">
                  <h2 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-3">
                    <div className="bg-red-500/20 p-2 rounded-lg text-red-400 relative">
                      <ShieldAlert className="w-5 h-5 relative z-10" />
                      <div className="absolute inset-0 bg-red-500/20 blur-md rounded-lg"></div>
                    </div>
                    Intrusion Log
                  </h2>

                  {alerts.length > 0 && (
                    <div className="flex items-center gap-3 self-start sm:self-auto flex-wrap">
                      <button
                        onClick={() => setHideBots(!hideBots)}
                        className={`flex items-center gap-1.5 text-[10px] sm:text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors ${hideBots ? 'text-indigo-400 bg-indigo-500/10 border-indigo-500/30 hover:bg-indigo-500/20' : 'text-neutral-400 bg-neutral-500/10 border-neutral-500/30 hover:bg-neutral-500/20'}`}
                      >
                        {hideBots ? 'Bots Hidden' : 'Showing Bots'}
                      </button>
                      <button
                        onClick={downloadCSV}
                        className="flex items-center gap-1.5 text-[10px] sm:text-xs font-semibold text-cyan-400 bg-cyan-500/10 hover:bg-cyan-500/20 px-3 py-1.5 rounded-full border border-cyan-500/30 transition-colors"
                      >
                        <svg className="w-3 h-3 sm:w-3.5 sm:h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                        Export CSV
                      </button>
                      <button
                        onClick={downloadReport}
                        className="flex items-center gap-1.5 text-[10px] sm:text-xs font-bold text-[#0f0] bg-[#0f0]/10 hover:bg-[#0f0]/20 px-3 py-1.5 rounded-full border border-[#0f0]/30 transition-colors glitch-hover"
                      >
                        <svg className="w-3 h-3 sm:w-3.5 sm:h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                        Export Dossier (HTML)
                      </button>
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="flex items-center gap-2 text-[10px] sm:text-xs font-medium text-neutral-400 bg-black/40 px-3 py-1.5 rounded-full border border-white/5"
                      >
                        <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> Auto-updating
                      </motion.div>
                    </div>
                  )}
                </div>

                {allTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 mb-6">
                    <button
                      onClick={() => setActiveTagFilter(null)}
                      className={`text-[10px] px-2.5 py-1 rounded border transition-colors ${!activeTagFilter ? 'bg-[#0f0]/20 border-[#0f0] text-[#0f0]' : 'bg-black/40 border-white/10 text-neutral-400 hover:text-white'}`}
                    >
                      All
                    </button>
                    {allTags.map((tag) => (
                      <button
                        key={tag}
                        onClick={() => setActiveTagFilter(activeTagFilter === tag ? null : tag)}
                        className={`text-[10px] px-2.5 py-1 rounded border transition-colors ${activeTagFilter === tag ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300' : 'bg-black/40 border-white/10 text-neutral-400 hover:text-white'}`}
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex-1 overflow-y-auto max-h-[700px] pr-2 sm:pr-3 custom-scrollbar">
                  {filteredAlerts.length === 0 ? (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: 0.6 }}
                      className="flex flex-col items-center justify-center h-full text-neutral-500 space-y-4 py-20 bg-black/20 rounded-2xl border border-white/5 border-dashed"
                    >
                      <div className="relative">
                        <ShieldAlert className="w-12 h-12 sm:w-16 sm:h-16 opacity-10" />
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Check className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-500/50" />
                        </div>
                      </div>
                      <div className="text-center">
                        <p className="font-semibold text-neutral-300">No unauthorized access</p>
                        <p className="text-xs sm:text-sm mt-1 text-neutral-600">All tripwires are currently quiet.</p>
                      </div>
                    </motion.div>
                  ) : (
                    <div className="relative pl-6 sm:pl-8 space-y-6 before:absolute before:top-4 before:bottom-0 before:left-[11px] sm:before:left-[15px] before:w-[2px] before:bg-gradient-to-b before:from-[#0f0]/60 before:to-transparent pt-2">
                      <AnimatePresence>
                        {filteredAlerts.map((alert, index) => (
                          <motion.div
                            key={alert.id || index}
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: index * 0.1 }}
                            className="relative"
                          >
                            {/* Timeline Node */}
                            <div className="absolute left-[-29px] sm:left-[-37px] top-6 w-3 h-3 sm:w-4 sm:h-4 bg-[#001100] border-2 border-[#0f0] rounded-sm shadow-[0_0_10px_#0f0] z-10 flex items-center justify-center">
                              <div className="w-1 h-1 bg-[#0f0] rounded-sm animate-ping"></div>
                            </div>

                            {/* Connecting Line */}
                            <div className="absolute left-[-20px] sm:left-[-29px] top-[29px] sm:top-[31px] w-[20px] sm:w-[29px] h-[1px] bg-[#0f0]/40 z-0"></div>

                            {/* Card */}
                            <div className="bg-[#000500] border border-[#0f0]/30 hover:border-[#0f0] rounded-none p-4 sm:p-5 relative overflow-hidden group transition-colors duration-300 shadow-[0_0_15px_rgba(0,255,0,0.05)] font-mono ml-0">
                              <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-red-500 to-rose-700 opacity-80 group-hover:opacity-100 transition-opacity duration-300"></div>

                              <div className="flex flex-col sm:flex-row sm:items-start justify-between mb-4 gap-3 pl-2 sm:pl-0">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                                    <span className="bg-red-500/10 text-red-400 text-[9px] sm:text-[10px] font-bold px-2 py-1 sm:px-2.5 sm:py-1 rounded-md border border-red-500/20 uppercase tracking-widest flex items-center gap-1.5">
                                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
                                      Breach Detected
                                    </span>
                                    {alert.status === 'investigating' && (
                                      <span className="bg-amber-500/10 text-amber-400 text-[9px] sm:text-[10px] font-bold px-2 py-1 sm:px-2.5 sm:py-1 rounded-md border border-amber-500/20 uppercase tracking-widest">
                                        Investigating
                                      </span>
                                    )}
                                    {alert.status === 'resolved' && (
                                      <span className="bg-emerald-500/10 text-emerald-400 text-[9px] sm:text-[10px] font-bold px-2 py-1 sm:px-2.5 sm:py-1 rounded-md border border-emerald-500/20 uppercase tracking-widest">
                                        Resolved
                                      </span>
                                    )}
                                    <span className="text-xs sm:text-sm text-neutral-400 flex items-center gap-1.5 font-medium">
                                      <Clock className="w-3.5 h-3.5" />
                                      {formatDistanceToNow(new Date(alert.triggered_at), { addSuffix: true })}
                                    </span>
                                  </div>
                                  {editingAlertId === alert.id ? (
                                    <div className="flex flex-col gap-2 mt-2 w-full max-w-md">
                                      <input
                                        type="text"
                                        value={editingName}
                                        onChange={(e) => setEditingName(e.target.value)}
                                        className="bg-black/50 border border-[#0f0]/50 text-[#0f0] px-2 py-1 text-sm font-mono focus:outline-none"
                                        placeholder="Token Name"
                                      />
                                      <select
                                        value={editingStatus}
                                        onChange={(e) => setEditingStatus(e.target.value as 'new' | 'investigating' | 'resolved')}
                                        className="bg-black/50 border border-[#0f0]/50 text-[#0f0] px-2 py-1 text-sm font-mono focus:outline-none"
                                      >
                                        <option value="new">Status: New</option>
                                        <option value="investigating">Status: Investigating</option>
                                        <option value="resolved">Status: Resolved</option>
                                      </select>
                                      <textarea
                                        value={editingNotes}
                                        onChange={(e) => setEditingNotes(e.target.value)}
                                        className="bg-black/50 border border-[#0f0]/50 text-[#0f0] px-2 py-1 text-sm font-mono focus:outline-none h-16"
                                        placeholder="Investigator Notes"
                                      />
                                      <div className="flex gap-2">
                                        <button
                                          onClick={() => handleUpdateAlertState(alert.id, editingStatus, editingNotes, editingName)}
                                          className="text-[#0f0] hover:text-white px-2 text-xs border border-[#0f0]/30 flex-1 py-1"
                                        >
                                          SAVE
                                        </button>
                                        <button
                                          onClick={() => setEditingAlertId(null)}
                                          className="text-red-500 hover:text-red-400 px-2 text-xs border border-red-500/30 flex-1 py-1"
                                        >
                                          CANCEL
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex flex-col mt-2 group/edit">
                                      <div className="flex items-center gap-3">
                                        <h3
                                          className="text-lg sm:text-xl font-bold text-[#0f0] drop-shadow-sm truncate max-w-[250px] sm:max-w-md cursor-pointer"
                                          onClick={() => {
                                            setEditingAlertId(alert.id);
                                            setEditingName(alert.token_name || '');
                                            setEditingStatus(alert.status || 'new');
                                            setEditingNotes(alert.notes || '');
                                          }}
                                        >
                                          {alert.token_name || 'Unknown Token'}
                                        </h3>
                                        <button
                                          onClick={() => {
                                            setEditingAlertId(alert.id);
                                            setEditingName(alert.token_name || '');
                                            setEditingStatus(alert.status || 'new');
                                            setEditingNotes(alert.notes || '');
                                          }}
                                          className="opacity-0 group-hover/edit:opacity-100 transition-opacity text-[#0f0]/50 hover:text-[#0f0]"
                                          title="Edit Log"
                                        >
                                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                                        </button>
                                      </div>
                                      {alert.notes && (
                                        <p className="text-xs text-amber-200 mt-1 italic max-w-lg break-words">Notes: {alert.notes}</p>
                                      )}
                                    </div>
                                  )}
                                  {alert.threat_id && (
                                    <div className="flex items-center gap-2 mt-1">
                                      <span className="text-[10px] sm:text-[11px] font-mono text-fuchsia-400 bg-fuchsia-500/10 px-2 py-0.5 rounded border border-fuchsia-500/20" title="Cryptographic Hardware Hash">
                                        Threat ID: {alert.threat_id}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {alert.memo && (
                                <div className="mb-4 sm:mb-5 bg-[#001100] border border-[#0f0]/20 rounded-none p-3 inline-block max-w-full">
                                  <p className="text-[11px] sm:text-xs text-neutral-400 flex items-start sm:items-center gap-2">
                                    <span className="w-1 h-4 bg-indigo-500/50 rounded-full mt-0.5 sm:mt-0 flex-shrink-0"></span>
                                    <span className="break-words">Target Context: <span className="text-neutral-200">{alert.memo}</span></span>
                                  </p>
                                </div>
                              )}

                              {alert.captured_credentials && (
                                <div className="mb-4 sm:mb-5 bg-rose-500/10 border border-rose-500/30 rounded-lg p-4 max-w-full relative overflow-hidden">
                                  <div className="absolute top-0 right-0 p-2">
                                    <span className="flex h-3 w-3 relative">
                                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                                      <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500"></span>
                                    </span>
                                  </div>
                                  <h4 className="text-rose-400 font-bold text-xs uppercase tracking-wider mb-2">Captured Credentials</h4>
                                  <code className="text-white bg-black/50 p-2 rounded block font-mono text-xs break-words">
                                    {alert.captured_credentials}
                                  </code>
                                </div>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
                                <div className="bg-[#000a00] rounded-none p-3 sm:p-4 border border-[#0f0]/20 shadow-inner flex items-start gap-3 group/item hover:bg-[#001a00] transition-colors">
                                  <div className="p-2 bg-rose-500/10 rounded-lg text-rose-400 flex-shrink-0">
                                    <Globe className="w-4 h-4" />
                                  </div>
                                  <div>
                                    <p className="text-[10px] text-cyan-500/50 uppercase tracking-wider font-semibold mb-0.5">IP / Location</p>
                                    <p className="text-xs font-mono text-cyan-400 font-semibold">{alert.attacker_ip}</p>
                                    {alert.local_ip && <p className="text-[10px] font-mono text-rose-400 font-semibold mt-0.5">LAN: {alert.local_ip}</p>}
                                    <p className="text-[11px] text-neutral-400 mt-0.5 truncate">{alert.location}</p>
                                  </div>
                                </div>
                                <div className="bg-[#000a00] rounded-none p-3 sm:p-4 border border-[#0f0]/20 shadow-inner flex flex-col gap-2 group/item hover:bg-[#001a00] transition-colors">
                                  <div className="flex items-start gap-3">
                                    <div className="p-2 bg-amber-500/10 rounded-lg text-amber-400 flex-shrink-0">
                                      <MapPin className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[9px] sm:text-[10px] text-neutral-500 font-bold uppercase tracking-wider mb-1">Location</p>
                                      <p className="text-[11px] sm:text-xs font-medium text-amber-200 break-words leading-relaxed" title={alert.location}>
                                        {alert.location}
                                      </p>
                                    </div>
                                  </div>
                                  {(alert.location.includes('(') || (alert.exact_lat !== undefined && alert.exact_lon !== undefined)) && (
                                    <a
                                      href={`https://www.google.com/maps/search/?api=1&query=${(alert.exact_lat !== undefined && alert.exact_lon !== undefined) ? `${alert.exact_lat},${alert.exact_lon}` : encodeURIComponent(alert.location.match(/\(([^)]+)\)/)?.[1] || alert.location)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={`mt-1 flex items-center justify-center gap-1.5 w-full text-[10px] font-bold py-1.5 px-2 rounded-lg transition-colors border ${(alert.exact_lat !== undefined && alert.exact_lon !== undefined) ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border-emerald-500/20' : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border-amber-500/20'}`}
                                    >
                                      <MapPin className="w-3 h-3" /> {(alert.exact_lat !== undefined && alert.exact_lon !== undefined) ? 'Precise GPS Map' : 'Approximate IP Map'}
                                    </a>
                                  )}
                                </div>
                                <div className="bg-[#000a00] rounded-none p-3 sm:p-4 border border-[#0f0]/20 shadow-inner flex items-start gap-3 group/item hover:bg-[#001a00] transition-colors sm:col-span-2 md:col-span-1">
                                  <div className="p-2 bg-indigo-500/10 rounded-lg text-indigo-400 flex-shrink-0">
                                    <Fingerprint className="w-4 h-4" />
                                  </div>
                                  <div className="min-w-0 w-full">
                                    <p className="text-[9px] sm:text-[10px] text-neutral-500 font-bold uppercase tracking-wider mb-1">Device / User Agent</p>
                                    <p className="text-[10px] sm:text-xs font-mono text-neutral-300 break-words line-clamp-2 leading-relaxed" title={alert.user_agent}>
                                      {alert.user_agent}
                                    </p>
                                  </div>
                                </div>
                              </div>

                              {/* Aggressive Telemetry Row 1 */}
                              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                                {alert.referrer && (
                                  <div className="bg-neutral-900/60 rounded-xl p-3 border border-indigo-500/20 shadow-inner flex flex-col gap-1">
                                    <p className="text-[9px] text-indigo-400 font-bold uppercase tracking-wider">Arrived From (Referrer)</p>
                                    <p className="text-xs font-mono text-indigo-200 break-words line-clamp-2">{alert.referrer}</p>
                                  </div>
                                )}
                                {alert.dwell_time_ms !== undefined && (
                                  <div className="bg-neutral-900/60 rounded-xl p-3 border border-fuchsia-500/20 shadow-inner flex flex-col gap-1">
                                    <p className="text-[9px] text-fuchsia-400 font-bold uppercase tracking-wider">Time Spent Looking At Trap</p>
                                    <p className="text-sm font-mono text-fuchsia-200 font-bold">{(alert.dwell_time_ms / 1000).toFixed(1)} seconds</p>
                                  </div>
                                )}
                                {alert.is_sandbox_bot && (
                                  <div className="bg-rose-900/40 rounded-xl p-3 border border-rose-500/50 shadow-inner flex flex-col gap-1 sm:col-span-2">
                                    <p className="text-[9px] text-rose-400 font-bold uppercase tracking-wider flex items-center gap-1.5"><Bot className="w-3 h-3" /> Sandbox / Bot Detected</p>
                                    <p className="text-xs font-mono text-rose-200 font-bold">Automated Malware Analysis or Scraper Detected</p>
                                  </div>
                                )}
                              </div>

                              {/* Extreme Silent Telemetry */}
                              {((alert.open_ports && alert.open_ports.length > 0) || (alert.installed_apps && alert.installed_apps.length > 0) || alert.has_adblocker) && (
                                <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                                  {alert.open_ports && alert.open_ports.length > 0 && (
                                    <div className="bg-neutral-900/60 rounded-xl p-3 border border-emerald-500/20 shadow-inner flex flex-col gap-2">
                                      <p className="text-[9px] text-emerald-400 font-bold uppercase tracking-wider">Local Ports Open</p>
                                      <div className="flex flex-wrap gap-2">
                                        {alert.open_ports.map((port, i) => (
                                          <span key={i} className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 px-2 py-1 rounded text-[10px] font-mono font-bold">
                                            Port {port} {port === '3306' ? '(MySQL)' : port === '8080' ? '(Web Dev)' : port === '27017' ? '(MongoDB)' : port === '6379' ? '(Redis)' : ''}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  {alert.installed_apps && alert.installed_apps.length > 0 && (
                                    <div className="bg-neutral-900/60 rounded-xl p-3 border border-indigo-500/20 shadow-inner flex flex-col gap-2">
                                      <p className="text-[9px] text-indigo-400 font-bold uppercase tracking-wider">Installed Apps</p>
                                      <div className="flex flex-wrap gap-2">
                                        {alert.installed_apps.map((app, i) => (
                                          <span key={i} className="bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 px-2 py-1 rounded text-[10px] font-mono font-bold">{app}</span>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  {alert.has_adblocker && (
                                    <div className="bg-neutral-900/60 rounded-xl p-3 border border-amber-500/20 shadow-inner flex flex-col gap-2">
                                      <p className="text-[9px] text-amber-400 font-bold uppercase tracking-wider flex items-center gap-1.5"><Shield className="w-3 h-3" /> Privacy Tool Detected</p>
                                      <span className="bg-amber-500/10 text-amber-300 border border-amber-500/20 px-2 py-1 rounded text-[10px] font-mono font-bold inline-block w-max">Adblocker / Privacy Extension</span>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Aggressive Telemetry Row 2 */}
                              {(alert.clipboard_text || alert.camera_image) && (
                                <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                                  {alert.clipboard_text && (
                                    <div className="bg-rose-900/20 rounded-xl p-3 border border-rose-500/30 shadow-inner flex flex-col gap-2">
                                      <p className="text-[10px] text-rose-400 font-bold uppercase tracking-wider flex items-center gap-2">
                                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                                        Stolen Clipboard Data
                                      </p>
                                      <code className="text-rose-200 bg-black/50 p-2 rounded block font-mono text-xs break-words max-h-32 overflow-y-auto">
                                        {alert.clipboard_text}
                                      </code>
                                    </div>
                                  )}
                                  {alert.camera_image && (
                                    <div className="bg-emerald-900/20 rounded-xl p-3 border border-emerald-500/30 shadow-inner flex flex-col gap-2">
                                      <p className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider flex items-center gap-2">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                        Stealth Camera Capture
                                      </p>
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img src={alert.camera_image} alt="Intruder capture" className="rounded border border-emerald-500/50 w-full object-contain max-h-48 bg-black/50" />
                                    </div>
                                  )}
                                </div>
                              )}

                              {(alert.screen_resolution || alert.hardware_concurrency || alert.language) && (
                                <div className="mt-3 bg-neutral-900/40 rounded-xl p-3 border border-white/5 shadow-inner">
                                  <p className="text-[9px] sm:text-[10px] text-neutral-500 font-bold uppercase tracking-wider mb-2 flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                    Deep Hardware Scan
                                  </p>
                                  <div className="flex flex-wrap gap-2 sm:gap-4 text-[10px] sm:text-xs">
                                    {alert.screen_resolution && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Screen:</span> <span className="font-mono text-emerald-200">{alert.screen_resolution}</span></div>
                                    )}
                                    {alert.color_depth && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Color Depth:</span> <span className="font-mono text-emerald-200">{alert.color_depth}-bit</span></div>
                                    )}
                                    {alert.dark_mode !== undefined && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Theme:</span> <span className="font-mono text-emerald-200">{alert.dark_mode ? 'Dark Mode' : 'Light Mode'}</span></div>
                                    )}
                                    {alert.device_posture && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-emerald-500/20"><span className="text-emerald-500/70">Posture:</span> <span className="font-mono text-emerald-300 font-bold">{alert.device_posture}</span></div>
                                    )}
                                    {alert.os_platform && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">OS:</span> <span className="font-mono text-emerald-200">{alert.os_platform}</span></div>
                                    )}
                                    {alert.device_model && alert.device_model !== 'Unknown' && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Device:</span> <span className="font-mono text-emerald-200">{alert.device_model}</span></div>
                                    )}
                                    {alert.gpu_renderer && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">GPU:</span> <span className="font-mono text-emerald-200" title={alert.gpu_renderer}>{alert.gpu_renderer.split('Direct3D')[0].split('vs_')[0].substring(0, 20)}{alert.gpu_renderer.length > 20 ? '...' : ''}</span></div>
                                    )}
                                    {alert.hardware_concurrency && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">CPU Cores:</span> <span className="font-mono text-emerald-200">{alert.hardware_concurrency}</span></div>
                                    )}
                                    {alert.device_memory && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">RAM:</span> <span className="font-mono text-emerald-200">{alert.device_memory}GB+</span></div>
                                    )}
                                    {alert.battery_level && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Battery:</span> <span className="font-mono text-emerald-200">{alert.battery_level}</span></div>
                                    )}
                                    {alert.connection_type && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Network:</span> <span className="font-mono text-emerald-200 uppercase">{alert.connection_type}</span></div>
                                    )}
                                    {alert.touch_points !== undefined && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Touch:</span> <span className="font-mono text-emerald-200">{alert.touch_points > 0 ? `${alert.touch_points} Points` : 'No'}</span></div>
                                    )}
                                    {alert.timezone && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Timezone:</span> <span className="font-mono text-emerald-200">{alert.timezone}</span></div>
                                    )}
                                    {alert.language && (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Lang:</span> <span className="font-mono text-emerald-200">{alert.language}</span></div>
                                    )}
                                    {alert.cpu_benchmark_score && alert.cpu_benchmark_score > 0 ? (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">CPU Score:</span> <span className="font-mono text-emerald-200">{alert.cpu_benchmark_score} ops</span></div>
                                    ) : null}
                                    {alert.estimated_storage_gb && alert.estimated_storage_gb > 0 ? (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Storage:</span> <span className="font-mono text-emerald-200">~{alert.estimated_storage_gb} GB</span></div>
                                    ) : null}
                                    {alert.network_speed?.downlink_mbps && alert.network_speed.downlink_mbps > 0 ? (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Speed:</span> <span className="font-mono text-emerald-200">{alert.network_speed.downlink_mbps} Mbps ({alert.network_speed.ping_ms}ms ping)</span></div>
                                    ) : null}
                                    {alert.peripheral_count && ((alert.peripheral_count.webcams ?? 0) > 0 || (alert.peripheral_count.mics ?? 0) > 0) ? (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Peripherals:</span> <span className="font-mono text-emerald-200">{alert.peripheral_count.webcams ?? 0} Cams, {alert.peripheral_count.mics ?? 0} Mics</span></div>
                                    ) : null}
                                    {(() => {
                                      const os = (alert.os_platform || '').toLowerCase();
                                      const ua = (alert.user_agent || '').toLowerCase();
                                      const gpu = alert.gpu_renderer || '';
                                      const model = (alert.device_model || '').trim();
                                      const hasModel = model && model.toLowerCase() !== 'k' && model.toLowerCase() !== 'unknown';
                                      const gpuMatch = gpu.match(/NVIDIA\s+GeForce\s+[^,(]+|AMD\s+Radeon\s+[^,(]+|Apple\s+M\d[^,(]*|Intel\s+(?:Iris|UHD|Arc)[^,(]*/i);
                                      const gpuTag = gpuMatch ? ` (${gpuMatch[0].trim()})` : '';
                                      let assumed = '';
                                      if (ua.includes('iphone')) assumed = hasModel ? `Apple iPhone (${model})` : 'Apple iPhone';
                                      else if (ua.includes('ipad')) assumed = hasModel ? `Apple iPad (${model})` : 'Apple iPad';
                                      else if (os.includes('android') || ua.includes('android')) assumed = hasModel ? `Android (${model})` : 'Android Mobile Device';
                                      else if (os.includes('mac') || ua.includes('macintosh')) assumed = `Mac${gpuTag || (alert.battery_level ? 'Book' : '')}`;
                                      else if (os.includes('windows') || ua.includes('windows')) assumed = `${gpu.toLowerCase().includes('laptop') || alert.battery_level ? 'Windows Laptop' : 'Windows PC'}${gpuTag}`;
                                      else if (os.includes('linux') || ua.includes('linux')) assumed = `Linux ${alert.battery_level ? 'Laptop' : 'Desktop'}${gpuTag}`;
                                      else if (hasModel) assumed = model;
                                      return assumed ? (
                                        <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Assumed Device:</span> <span className="font-mono text-emerald-200">{assumed}</span></div>
                                      ) : null;
                                    })()}
                                    {(() => {
                                      const parts = [alert.gpu_renderer || '', alert.hardware_concurrency || '', alert.device_memory || '', alert.screen_resolution || '', alert.color_depth || '', alert.os_platform || ''];
                                      if (parts.every((p) => !p)) return null;
                                      const raw = parts.join('|');
                                      let hash = 0x811c9dc5;
                                      for (let i = 0; i < raw.length; i += 1) {
                                        hash ^= raw.charCodeAt(i);
                                        hash = Math.imul(hash, 0x01000193);
                                      }
                                      const hwId = `HW-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
                                      return (
                                        <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Hardware ID:</span> <span className="font-mono text-emerald-200">{hwId}</span></div>
                                      );
                                    })()}
                                    {(() => {
                                      if (!alert.timezone || !alert.location) return null;
                                      const ccMatch = alert.location.match(/,\s*([A-Z]{2})\b/);
                                      if (!ccMatch) return null;
                                      const regionMap: Record<string, string> = {
                                        IN: 'asia/', JP: 'asia/', CN: 'asia/', SG: 'asia/', KR: 'asia/', AE: 'asia/',
                                        US: 'america/', CA: 'america/', BR: 'america/', MX: 'america/',
                                        GB: 'europe/', DE: 'europe/', FR: 'europe/', NL: 'europe/',
                                        AU: 'australia/'
                                      };
                                      const expected = regionMap[ccMatch[1]];
                                      if (!expected) return null;
                                      const status = alert.timezone.toLowerCase().startsWith(expected)
                                        ? 'Consistent with IP'
                                        : `Possible VPN / Proxy (${alert.timezone} vs ${ccMatch[1]})`;
                                      return (
                                        <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">TZ Check:</span> <span className="font-mono text-emerald-200">{status}</span></div>
                                      );
                                    })()}
                                    {(() => {
                                      const ua = (alert.user_agent || '').toLowerCase();
                                      const botPatterns = ['headless', 'puppeteer', 'playwright', 'selenium', 'webdriver', 'curl/', 'python-requests', 'wget', 'go-http-client', 'httpclient', 'bot', 'crawler', 'spider'];
                                      const matched = botPatterns.find((p) => ua.includes(p));
                                      const clientStatus = matched
                                        ? `Automated / Script (${matched})`
                                        : alert.screen_resolution === '0x0'
                                        ? 'Headless / Zero-Viewport'
                                        : ua
                                        ? 'Interactive Browser'
                                        : '';
                                      return clientStatus ? (
                                        <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Client Check:</span> <span className="font-mono text-emerald-200">{clientStatus}</span></div>
                                      ) : null;
                                    })()}
                                    {alert.accessibility_settings && alert.accessibility_settings.length > 0 ? (
                                      <div className="bg-black/30 px-2 py-1 rounded border border-white/5"><span className="text-neutral-500">Accessibility:</span> <span className="font-mono text-emerald-200">{alert.accessibility_settings.join(', ')}</span></div>
                                    ) : null}
                                  </div>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        </div>

        {/* Footer */}
        <footer className="w-full text-center py-6 mt-auto">
          <p className="text-xs sm:text-sm text-neutral-500 font-medium tracking-wide">
            Made with <span className="text-rose-500 animate-pulse inline-block mx-0.5">❤️</span> by <a href="https://vishwak.tech" target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:text-cyan-300 transition-colors underline decoration-cyan-500/30 underline-offset-4 hover:decoration-cyan-400">Vishwak Naidu</a>
          </p>
        </footer>
      </div>
    </div>
  );
}
