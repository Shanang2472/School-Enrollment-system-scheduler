import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';

type Tab =
  | 'overview'
  | 'audit_logs'
  | 'sessions'
  | 'login_events'
  | 'accounts'
  | 'data_access'
  | 'incidents'
  | 'backups'
  | 'mfa'
  | 'privacy';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'overview',     label: 'Security Overview',  icon: '🛡️' },
  { id: 'audit_logs',   label: 'Audit Log',           icon: '📋' },
  { id: 'sessions',     label: 'Active Sessions',     icon: '🔐' },
  { id: 'login_events', label: 'Login Monitor',       icon: '🔑' },
  { id: 'accounts',     label: 'Access Review',       icon: '👥' },
  { id: 'data_access',  label: 'Data Access History', icon: '📂' },
  { id: 'incidents',    label: 'Incident Records',    icon: '⚠️' },
  { id: 'backups',      label: 'Backup Status',       icon: '💾' },
  { id: 'mfa',          label: 'MFA Setup',           icon: '🔒' },
  { id: 'privacy',      label: 'Privacy & Retention', icon: '🏛️' },
];

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${color}`}>
      {label}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  const map: Record<string, string> = {
    CRITICAL: 'bg-red-100 text-red-800',
    HIGH:     'bg-orange-100 text-orange-800',
    MEDIUM:   'bg-yellow-100 text-yellow-800',
    LOW:      'bg-green-100 text-green-800',
  };
  return <Badge label={severity} color={map[severity] ?? 'bg-slate-100 text-slate-700'} />;
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    ACTIVE:        'bg-green-100 text-green-800',
    INACTIVE:      'bg-slate-100 text-slate-600',
    OPEN:          'bg-red-100 text-red-700',
    INVESTIGATING: 'bg-yellow-100 text-yellow-800',
    RESOLVED:      'bg-blue-100 text-blue-800',
    CLOSED:        'bg-slate-100 text-slate-600',
    SUCCESS:       'bg-green-100 text-green-800',
    FAILED:        'bg-red-100 text-red-700',
    PARTIAL:       'bg-yellow-100 text-yellow-700',
  };
  return <Badge label={status} color={map[status] ?? 'bg-slate-100 text-slate-700'} />;
}

function fmt(d: string | null) {
  if (!d) return '—';
  try { return new Date(d).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }); }
  catch { return d; }
}

// ── Overview ──────────────────────────────────────────────────────────────────
function OverviewTab() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    db.getSecurityOverview().then(r => { setData(r?.overview ?? null); setLoading(false); });
  }, []);

  if (loading) return <Spinner />;
  if (!data) return <EmptyState msg="Unable to load security overview." />;

  const cards = [
    { label: 'Active Sessions',        value: data.activeSessions,       color: 'text-blue-700',   bg: 'bg-blue-50' },
    { label: 'Locked Accounts',        value: data.lockedAccounts,       color: 'text-red-700',    bg: 'bg-red-50' },
    { label: 'Failed Logins (24 h)',   value: data.failedLoginsLast24h,  color: 'text-orange-700', bg: 'bg-orange-50' },
    { label: 'Open Incidents',         value: data.openIncidents,        color: 'text-yellow-700', bg: 'bg-yellow-50' },
    { label: 'Total Users',            value: data.totalUsers,           color: 'text-slate-700',  bg: 'bg-slate-50' },
    { label: 'MFA-Enabled Users',      value: data.mfaEnabled,           color: 'text-green-700',  bg: 'bg-green-50' },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {cards.map(c => (
          <div key={c.label} className={`${c.bg} rounded-xl p-5 shadow-sm`}>
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">{c.label}</p>
            <p className={`text-3xl font-bold mt-1 ${c.color}`}>{c.value ?? '—'}</p>
          </div>
        ))}
      </div>
      {data.lastBackup ? (
        <div className="bg-white border rounded-xl p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Last Backup</p>
          <p className="text-sm text-slate-700">
            <strong>{data.lastBackup.type}</strong> — <StatusBadge status={data.lastBackup.status} /> — {fmt(data.lastBackup.createdAt)}
          </p>
        </div>
      ) : (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
          ⚠️ No backup records found. Record a manual backup after completing your first database export.
        </div>
      )}
      <ComplianceNotice />
    </div>
  );
}

function ComplianceNotice() {
  return (
    <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 text-sm text-blue-900 space-y-2">
      <p className="font-semibold">Implementation Notice</p>
      <p>
        This Security &amp; Compliance module records implemented technical controls. The presence of these controls does
        not constitute legal compliance with RA 10173, ISO/IEC 27001, or any certification standard.
        Compliance requires school management review, a formal Data Protection Impact Assessment, appointment of a
        Data Protection Officer, submission of required NPC registrations, and independent security assessment.
      </p>
      <p className="text-xs text-blue-700">
        Identified risks and implemented safeguards must be documented separately and reviewed by qualified personnel.
      </p>
    </div>
  );
}

// ── Audit Log ─────────────────────────────────────────────────────────────────
function AuditLogTab() {
  const [logs, setLogs]   = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage]   = useState(0);
  const [search, setSearch]     = useState('');
  const [entityType, setEntity] = useState('');
  const [from, setFrom]         = useState('');
  const [to, setTo]             = useState('');
  const [loading, setLoading]   = useState(false);
  const limit = 50;

  const load = useCallback(async () => {
    setLoading(true);
    const r = await db.getAuditLogs({ limit, offset: page * limit, search, entityType, from, to });
    setLogs(r.logs);
    setTotal(r.total);
    setLoading(false);
  }, [page, search, entityType, from, to]);

  useEffect(() => { load(); }, [load]);

  const entities = ['','AUTH','STUDENT','TEACHER','SECTION','SCHEDULE','GRADE','GUIDANCE','HEALTH','SETTING','USER','BACKUP','SECURITY_INCIDENT'];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input className={inputCls} placeholder="Search action / user / entity…" value={search}
          onChange={e => { setSearch(e.target.value); setPage(0); }} />
        <select className={inputCls} value={entityType} onChange={e => { setEntity(e.target.value); setPage(0); }}>
          {entities.map(e => <option key={e} value={e}>{e || 'All entity types'}</option>)}
        </select>
        <input type="date" className={inputCls} value={from} onChange={e => setFrom(e.target.value)} />
        <input type="date" className={inputCls} value={to}   onChange={e => setTo(e.target.value)} />
        <button className={btnCls} onClick={() => { setPage(0); load(); }}>Filter</button>
      </div>
      {loading ? <Spinner /> : (
        <>
          <p className="text-xs text-slate-500">{total} records total</p>
          <div className="overflow-x-auto rounded-xl border shadow-sm">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase tracking-wide">
                <tr>{['When','User','Role','Action','Entity','Details','IP'].map(h => (
                  <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="px-3 py-2 whitespace-nowrap text-slate-500">{fmt(l.createdAt)}</td>
                    <td className="px-3 py-2 font-medium">{l.username ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{l.role ?? ''}</td>
                    <td className="px-3 py-2">
                      <span className={`font-semibold ${l.action?.includes('FAIL') || l.action?.includes('DELETE') ? 'text-red-600' : 'text-slate-800'}`}>
                        {l.action}
                      </span>
                    </td>
                    <td className="px-3 py-2">{l.entityType ?? ''}{l.entityId ? ` #${l.entityId}` : ''}</td>
                    <td className="px-3 py-2 max-w-xs truncate text-slate-500">{l.details ?? ''}</td>
                    <td className="px-3 py-2 text-slate-400">{l.ipAddress}</td>
                  </tr>
                ))}
                {logs.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No records found</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2 items-center text-xs">
            <button className={btnSmCls} disabled={page === 0} onClick={() => setPage(p => p - 1)}>← Prev</button>
            <span className="text-slate-500">Page {page + 1} of {Math.max(1, Math.ceil(total / limit))}</span>
            <button className={btnSmCls} disabled={(page + 1) * limit >= total} onClick={() => setPage(p => p + 1)}>Next →</button>
          </div>
        </>
      )}
    </div>
  );
}

// ── Active Sessions ───────────────────────────────────────────────────────────
function SessionsTab() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading]   = useState(true);

  const load = async () => {
    setLoading(true);
    setSessions(await db.getActiveSessions());
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const revoke = async (id: string) => {
    if (!confirm('Force-logout this session?')) return;
    await db.revokeSession(id);
    load();
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">{sessions.length} active session{sessions.length !== 1 ? 's' : ''}</p>
        <button className={btnCls} onClick={load}>Refresh</button>
      </div>
      <div className="overflow-x-auto rounded-xl border shadow-sm">
        <table className="min-w-full text-xs">
          <thead className="bg-slate-50 text-slate-600 uppercase tracking-wide">
            <tr>{['User','Role','IP Address','Last Activity','Expires',''].map(h => (
              <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>
            ))}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sessions.map((s, i) => (
              <tr key={i} className="hover:bg-slate-50">
                <td className="px-3 py-2 font-medium">{s.username}</td>
                <td className="px-3 py-2 text-slate-500">{s.role}</td>
                <td className="px-3 py-2 text-slate-400">{s.ipAddress}</td>
                <td className="px-3 py-2 text-slate-500">{fmt(s.lastActivityAt)}</td>
                <td className="px-3 py-2 text-slate-500">{fmt(s.expiresAt)}</td>
                <td className="px-3 py-2">
                  <button onClick={() => revoke(s.id)}
                    className="text-red-600 hover:text-red-800 font-medium text-xs underline">
                    Revoke
                  </button>
                </td>
              </tr>
            ))}
            {sessions.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">No active sessions</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Login Events ──────────────────────────────────────────────────────────────
function LoginEventsTab() {
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    db.getLoginEvents(100).then(e => { setEvents(e); setLoading(false); });
  }, []);

  if (loading) return <Spinner />;

  return (
    <div className="overflow-x-auto rounded-xl border shadow-sm">
      <table className="min-w-full text-xs">
        <thead className="bg-slate-50 text-slate-600 uppercase tracking-wide">
          <tr>{['When','User','Action','IP','Details'].map(h => (
            <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>
          ))}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {events.map((e, i) => (
            <tr key={i} className="hover:bg-slate-50">
              <td className="px-3 py-2 whitespace-nowrap text-slate-500">{fmt(e.createdAt)}</td>
              <td className="px-3 py-2 font-medium">{e.username ?? '—'}</td>
              <td className="px-3 py-2">
                <span className={e.action === 'LOGIN' ? 'text-green-700 font-semibold'
                               : e.action?.includes('FAIL') || e.action?.includes('MFA') ? 'text-red-600 font-semibold'
                               : 'text-slate-700'}>
                  {e.action}
                </span>
              </td>
              <td className="px-3 py-2 text-slate-400">{e.ipAddress}</td>
              <td className="px-3 py-2 max-w-xs truncate text-slate-400">{e.details ?? ''}</td>
            </tr>
          ))}
          {events.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">No events found</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// ── Account Access Review ─────────────────────────────────────────────────────
function AccountReviewTab() {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    db.getAccountReview().then(a => { setAccounts(a); setLoading(false); });
  }, []);

  const unlock = async (id: string) => {
    await db.updateAccount({ userId: id, unlock: true });
    setAccounts(prev => prev.map(a => a.id === id ? { ...a, lockedUntil: null, failedLoginAttempts: 0 } : a));
  };

  const toggle = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (!confirm(`Set account to ${newStatus}?`)) return;
    await db.updateAccount({ userId: id, accountStatus: newStatus });
    setAccounts(prev => prev.map(a => a.id === id ? { ...a, accountStatus: newStatus } : a));
  };

  if (loading) return <Spinner />;

  return (
    <div className="overflow-x-auto rounded-xl border shadow-sm">
      <table className="min-w-full text-xs">
        <thead className="bg-slate-50 text-slate-600 uppercase tracking-wide">
          <tr>{['User','Role','Status','Last Login','IP','MFA','Active Sessions','Actions'].map(h => (
            <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>
          ))}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {accounts.map((a, i) => (
            <tr key={i} className="hover:bg-slate-50">
              <td className="px-3 py-2 font-medium">{a.username}</td>
              <td className="px-3 py-2 text-slate-500">{a.role}</td>
              <td className="px-3 py-2"><StatusBadge status={a.accountStatus} /></td>
              <td className="px-3 py-2 text-slate-500">{fmt(a.lastLoginAt)}</td>
              <td className="px-3 py-2 text-slate-400">{a.lastLoginIp ?? '—'}</td>
              <td className="px-3 py-2">{a.mfaEnabled ? '✅' : '—'}</td>
              <td className="px-3 py-2 text-slate-700">{a.activeSessions ?? 0}</td>
              <td className="px-3 py-2 flex gap-2">
                {a.lockedUntil && (
                  <button onClick={() => unlock(a.id)} className="text-orange-600 hover:text-orange-800 underline font-medium">
                    Unlock
                  </button>
                )}
                <button onClick={() => toggle(a.id, a.accountStatus)}
                  className={`underline font-medium ${a.accountStatus === 'ACTIVE' ? 'text-red-600 hover:text-red-800' : 'text-green-600 hover:text-green-800'}`}>
                  {a.accountStatus === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                </button>
              </td>
            </tr>
          ))}
          {accounts.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">No accounts found</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// ── Data Access History ───────────────────────────────────────────────────────
function DataAccessTab() {
  const [records, setRecords]   = useState<any[]>([]);
  const [loading, setLoading]   = useState(true);
  const [entityType, setEntity] = useState('');

  const entities = ['', 'STUDENT', 'GUIDANCE', 'HEALTH', 'GRADE', 'ATTENDANCE'];

  const load = useCallback(async () => {
    setLoading(true);
    setRecords(await db.getDataAccessHistory(entityType || undefined, 100));
    setLoading(false);
  }, [entityType]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <select className={inputCls} value={entityType} onChange={e => setEntity(e.target.value)}>
          {entities.map(e => <option key={e} value={e}>{e || 'All sensitive types'}</option>)}
        </select>
        <button className={btnCls} onClick={load}>Filter</button>
      </div>
      {loading ? <Spinner /> : (
        <div className="overflow-x-auto rounded-xl border shadow-sm">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase tracking-wide">
              <tr>{['When','User','Action','Entity Type','Entity ID','IP'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>
              ))}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="px-3 py-2 whitespace-nowrap text-slate-500">{fmt(r.createdAt)}</td>
                  <td className="px-3 py-2 font-medium">{r.username ?? '—'}</td>
                  <td className="px-3 py-2 font-semibold text-slate-800">{r.action}</td>
                  <td className="px-3 py-2 text-slate-500">{r.entityType}</td>
                  <td className="px-3 py-2 text-slate-500">{r.entityId ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-400">{r.ipAddress}</td>
                </tr>
              ))}
              {records.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">No records</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Incidents ─────────────────────────────────────────────────────────────────
const INCIDENT_TYPES = ['UNAUTHORIZED_ACCESS','DATA_BREACH','PHISHING','MALWARE','SYSTEM_FAILURE','POLICY_VIOLATION','OTHER'];
const SEVERITIES     = ['CRITICAL','HIGH','MEDIUM','LOW'];
const INC_STATUSES   = ['OPEN','INVESTIGATING','RESOLVED','CLOSED'];

function IncidentsTab() {
  const [incidents, setIncidents] = useState<any[]>([]);
  const [loading, setLoading]     = useState(true);
  const [showForm, setShowForm]   = useState(false);
  const [selected, setSelected]   = useState<any>(null);
  const [form, setForm] = useState({ title: '', type: 'OTHER', severity: 'MEDIUM', summary: '', occurredAt: '', status: 'OPEN' });

  const load = async () => {
    setLoading(true);
    setIncidents(await db.getIncidents());
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const submit = async () => {
    if (!form.title || !form.summary) { alert('Title and summary are required'); return; }
    await db.createIncident(form);
    setShowForm(false);
    setForm({ title: '', type: 'OTHER', severity: 'MEDIUM', summary: '', occurredAt: '', status: 'OPEN' });
    load();
  };

  const updateStatus = async (id: string, status: string) => {
    await db.updateIncident({ id, status });
    load();
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      <button className={btnCls} onClick={() => setShowForm(s => !s)}>
        {showForm ? 'Cancel' : '+ Report New Incident'}
      </button>

      {showForm && (
        <div className="bg-white border rounded-xl p-5 shadow-sm space-y-3">
          <p className="font-semibold text-slate-700">New Security Incident</p>
          <input className={inputCls} placeholder="Title" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
          <div className="flex gap-2 flex-wrap">
            <select className={inputCls} value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
              {INCIDENT_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
            <select className={inputCls} value={form.severity} onChange={e => setForm(f => ({ ...f, severity: e.target.value }))}>
              {SEVERITIES.map(s => <option key={s}>{s}</option>)}
            </select>
            <input type="datetime-local" className={inputCls} value={form.occurredAt}
              onChange={e => setForm(f => ({ ...f, occurredAt: e.target.value }))} />
          </div>
          <textarea className={`${inputCls} w-full h-24 resize-none`} placeholder="Summary of the incident…"
            value={form.summary} onChange={e => setForm(f => ({ ...f, summary: e.target.value }))} />
          <button className={btnCls} onClick={submit}>Submit Incident</button>
        </div>
      )}

      {incidents.length === 0 && !showForm && <EmptyState msg="No security incidents recorded." />}

      <div className="space-y-3">
        {incidents.map((inc, i) => (
          <div key={i} className="bg-white border rounded-xl p-4 shadow-sm space-y-2">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold text-slate-800">{inc.title}</p>
              <div className="flex gap-2 items-center shrink-0">
                <SeverityBadge severity={inc.severity} />
                <StatusBadge status={inc.status} />
              </div>
            </div>
            <p className="text-xs text-slate-500">{inc.type} · Occurred: {fmt(inc.occurredAt)} · Reported by: {inc.reportedByName ?? '—'}</p>
            <p className="text-sm text-slate-700">{inc.summary}</p>
            {inc.resolution && <p className="text-xs text-green-700 bg-green-50 rounded p-2">Resolution: {inc.resolution}</p>}
            {inc.status !== 'CLOSED' && (
              <div className="flex gap-2">
                {INC_STATUSES.filter(s => s !== inc.status).map(s => (
                  <button key={s} onClick={() => updateStatus(inc.id, s)}
                    className="text-xs text-blue-600 hover:text-blue-800 underline">
                    → {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Backup Status ─────────────────────────────────────────────────────────────
function BackupsTab() {
  const [backups, setBackups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ type: 'MANUAL', status: 'SUCCESS', location: '', notes: '' });
  const [saving, setSaving]   = useState(false);

  const load = async () => { setLoading(true); setBackups(await db.getBackupRecords()); setLoading(false); };
  useEffect(() => { load(); }, []);

  const record = async () => {
    setSaving(true);
    await db.recordBackup(form);
    setForm({ type: 'MANUAL', status: 'SUCCESS', location: '', notes: '' });
    setSaving(false);
    load();
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border rounded-xl p-5 shadow-sm space-y-3">
        <p className="font-semibold text-slate-700">Record a Backup</p>
        <div className="flex gap-2 flex-wrap">
          <select className={inputCls} value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
            {['MANUAL','AUTOMATIC','PRE_MIGRATION'].map(t => <option key={t}>{t}</option>)}
          </select>
          <select className={inputCls} value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
            {['SUCCESS','FAILED','PARTIAL'].map(t => <option key={t}>{t}</option>)}
          </select>
          <input className={inputCls} placeholder="Storage location / path" value={form.location}
            onChange={e => setForm(f => ({ ...f, location: e.target.value }))} />
          <input className={inputCls} placeholder="Notes (optional)" value={form.notes}
            onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
        </div>
        <button className={btnCls} disabled={saving} onClick={record}>
          {saving ? 'Saving…' : 'Record Backup'}
        </button>
      </div>

      {loading ? <Spinner /> : (
        <div className="overflow-x-auto rounded-xl border shadow-sm">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase tracking-wide">
              <tr>{['Date','Type','Status','Location','Notes'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>
              ))}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.map((b, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="px-3 py-2 whitespace-nowrap text-slate-500">{fmt(b.createdAt)}</td>
                  <td className="px-3 py-2 font-medium">{b.type}</td>
                  <td className="px-3 py-2"><StatusBadge status={b.status} /></td>
                  <td className="px-3 py-2 max-w-xs truncate text-slate-500">{b.location || '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{b.notes || '—'}</td>
                </tr>
              ))}
              {backups.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">No backup records</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── MFA Setup ─────────────────────────────────────────────────────────────────
function MfaTab() {
  const [step, setStep]        = useState<'idle'|'setup'|'done'>('idle');
  const [secret, setSecret]    = useState('');
  const [qrUrl, setQrUrl]      = useState('');
  const [code, setCode]        = useState('');
  const [msg, setMsg]          = useState('');
  const [loading, setLoading]  = useState(false);

  const generate = async () => {
    setLoading(true);
    try {
      const r = await db.generateMfaSecret();
      setSecret(r.secret);
      setQrUrl(r.otpauthUrl);
      setStep('setup');
    } catch (e: any) { setMsg(e.message); }
    setLoading(false);
  };

  const verify = async () => {
    setLoading(true);
    setMsg('');
    try {
      await db.verifyAndEnableMfa(code);
      setStep('done');
      setMsg('MFA enabled successfully. You will be prompted for your authenticator code on next login.');
    } catch (e: any) { setMsg(e.message); }
    setLoading(false);
  };

  return (
    <div className="max-w-lg space-y-5">
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-900">
        <p className="font-semibold mb-1">Multi-Factor Authentication</p>
        <p>MFA is required for ADMIN and PRINCIPAL accounts. After enabling, you will need to enter a 6-digit code from an authenticator app (Google Authenticator, Authy, or similar) on every login.</p>
      </div>

      {step === 'idle' && (
        <button className={btnCls} disabled={loading} onClick={generate}>
          {loading ? 'Generating…' : 'Set Up MFA for My Account'}
        </button>
      )}

      {step === 'setup' && (
        <div className="bg-white border rounded-xl p-5 shadow-sm space-y-4">
          <p className="font-semibold text-slate-700">1. Scan or enter this key in your authenticator app</p>
          <div className="bg-slate-50 rounded-lg p-3 font-mono text-sm break-all">{secret}</div>
          <p className="text-xs text-slate-500">Or use this otpauth URL: <span className="break-all">{qrUrl}</span></p>
          <p className="font-semibold text-slate-700 mt-2">2. Enter the 6-digit code from your app to confirm</p>
          <input className={`${inputCls} text-center text-xl tracking-widest font-mono w-40`}
            maxLength={6} value={code} onChange={e => setCode(e.target.value)} placeholder="000000" />
          <div className="flex gap-2">
            <button className={btnCls} disabled={loading || code.length !== 6} onClick={verify}>
              {loading ? 'Verifying…' : 'Verify & Enable'}
            </button>
            <button className="px-4 py-2 rounded-lg border text-sm font-medium text-slate-600 hover:bg-slate-50"
              onClick={() => { setStep('idle'); setCode(''); setMsg(''); }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-green-800 font-medium">
          ✅ {msg}
        </div>
      )}

      {msg && step !== 'done' && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-red-700 text-sm">{msg}</div>
      )}
    </div>
  );
}

// ── Privacy & Retention ───────────────────────────────────────────────────────
function PrivacyTab() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [saved, setSaved]       = useState(false);

  useEffect(() => {
    db.getPrivacySettings().then(s => { setSettings(s); setLoading(false); });
  }, []);

  const set = (k: string, v: string) => setSettings(prev => ({ ...prev, [k]: v }));

  const save = async () => {
    setSaving(true);
    await db.savePrivacySettings(settings);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  if (loading) return <Spinner />;

  const Field = ({ label, k, type = 'text', hint }: { label: string; k: string; type?: string; hint?: string }) => (
    <div className="space-y-1">
      <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">{label}</label>
      <input type={type} className={inputCls} value={settings[k] ?? ''} onChange={e => set(k, e.target.value)} />
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </div>
  );

  return (
    <div className="max-w-2xl space-y-6">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
        <p className="font-semibold">RA 10173 — Philippine Data Privacy Act of 2012</p>
        <p className="mt-1">These settings record your school's privacy governance configuration. Filling in these fields does not constitute NPC registration or formal DPA compliance. Schools must register with the NPC and appoint a certified DPO separately.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field label="Data Protection Officer Name"  k="privacy_dpo_name" />
        <Field label="DPO Email Address"             k="privacy_dpo_email" type="email" />
        <Field label="Privacy Notice URL"            k="privacy_notice_url"
               hint="Link to the full privacy notice shown to users" />
        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Show Consent Prompt on First Login</label>
          <select className={inputCls} value={settings['privacy_consent_required'] ?? '0'} onChange={e => set('privacy_consent_required', e.target.value)}>
            <option value="0">No</option>
            <option value="1">Yes — show on first portal login</option>
          </select>
        </div>
      </div>

      <div className="border-t pt-4">
        <p className="text-sm font-semibold text-slate-700 mb-3">Data Retention Periods</p>
        <p className="text-xs text-slate-500 mb-3">Configure how long each category of records is retained before archival or disposal. Consult legal counsel to confirm periods align with DepEd policy and RA 10173.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Student Learner Records"    k="privacy_retention_students"  hint="e.g. 10 years" />
          <Field label="Guidance / Counseling"      k="privacy_retention_guidance"  hint="e.g. 7 years" />
          <Field label="Health / Clinic Records"    k="privacy_retention_health"    hint="e.g. 7 years" />
          <Field label="Audit Logs"                 k="privacy_retention_audit_logs" hint="e.g. 3 years" />
        </div>
      </div>

      <div className="border-t pt-4">
        <p className="text-sm font-semibold text-slate-700 mb-3">Data Classification Labels in Use</p>
        <Field label="Data classes (comma-separated)" k="privacy_data_classes"
               hint="e.g. personal_information,sensitive_personal_information,public_information" />
      </div>

      <div className="flex items-center gap-3">
        <button className={btnCls} disabled={saving} onClick={save}>
          {saving ? 'Saving…' : 'Save Privacy Settings'}
        </button>
        {saved && <span className="text-green-600 text-sm font-medium">✅ Saved</span>}
      </div>
    </div>
  );
}

// ── Shared UI ─────────────────────────────────────────────────────────────────
const inputCls = 'px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white';
const btnCls   = 'px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed';
const btnSmCls = 'px-3 py-1 rounded border text-xs font-medium hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed';

function Spinner() {
  return <div className="flex justify-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>;
}

function EmptyState({ msg }: { msg: string }) {
  return <div className="text-center py-12 text-slate-400 text-sm">{msg}</div>;
}

// ── Main Page ─────────────────────────────────────────────────────────────────
const SecurityCompliancePage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('overview');

  const renderTab = () => {
    switch (activeTab) {
      case 'overview':     return <OverviewTab />;
      case 'audit_logs':   return <AuditLogTab />;
      case 'sessions':     return <SessionsTab />;
      case 'login_events': return <LoginEventsTab />;
      case 'accounts':     return <AccountReviewTab />;
      case 'data_access':  return <DataAccessTab />;
      case 'incidents':    return <IncidentsTab />;
      case 'backups':      return <BackupsTab />;
      case 'mfa':          return <MfaTab />;
      case 'privacy':      return <PrivacyTab />;
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Tab bar */}
      <div className="flex flex-wrap gap-1 p-3 border-b bg-white shrink-0 overflow-x-auto">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors
              ${activeTab === t.id
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'}`}
          >
            <span>{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-6 bg-slate-50">
        {renderTab()}
      </div>
    </div>
  );
};

export default SecurityCompliancePage;
