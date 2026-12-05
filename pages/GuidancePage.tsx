import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { GuidanceRecord, GuidanceReferral } from '../types';

const GuidancePage: React.FC = () => {
  const [records, setRecords] = useState<GuidanceRecord[]>([]);
  const [referrals, setReferrals] = useState<GuidanceReferral[]>([]);
  const [activeTab, setActiveTab] = useState<'records' | 'referrals'>('records');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formType, setFormType] = useState<'record' | 'referral'>('record');
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [recs, refs] = await Promise.all([db.getGuidanceRecords(), db.getGuidanceReferrals()]);
    setRecords(recs);
    setReferrals(refs);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSave = async () => {
    setSaving(true); setError('');
    try {
      if (formType === 'record') {
        await db.saveGuidanceRecord(form);
      } else {
        await db.saveGuidanceReferral(form);
      }
      setShowForm(false);
      setForm({});
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const priorityColor = (p: string) =>
    p === 'URGENT' ? 'bg-red-100 text-red-700' :
    p === 'HIGH' ? 'bg-orange-100 text-orange-700' :
    p === 'MEDIUM' ? 'bg-amber-100 text-amber-700' :
    'bg-slate-100 text-slate-600';

  const statusColor = (s: string) =>
    s === 'PENDING' ? 'bg-amber-100 text-amber-700' :
    s === 'IN_PROGRESS' ? 'bg-blue-100 text-blue-700' :
    s === 'RESOLVED' ? 'bg-emerald-100 text-emerald-700' :
    'bg-slate-100 text-slate-600';

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Header actions */}
      <div className="flex gap-2 justify-end">
        <button onClick={() => { setFormType('record'); setForm({ sessionType: 'INDIVIDUAL', isConfidential: true }); setShowForm(true); }}
          className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
          + Session Record
        </button>
        <button onClick={() => { setFormType('referral'); setForm({ priority: 'MEDIUM' }); setShowForm(true); }}
          className="px-4 py-2 bg-slate-700 text-white text-sm font-medium rounded-lg hover:bg-slate-800">
          + Referral
        </button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {/* Form Panel */}
      {showForm && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-4">
            {formType === 'record' ? 'New Counseling Session Record' : 'New Referral'}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Student ID *</label>
              <input value={form.studentId || ''} onChange={e => setForm(p => ({ ...p, studentId: e.target.value }))}
                placeholder="Student ID…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            {formType === 'record' ? (
              <>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Session Date *</label>
                  <input type="date" value={form.sessionDate || ''} onChange={e => setForm(p => ({ ...p, sessionDate: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Session Type</label>
                  <select value={form.sessionType || 'INDIVIDUAL'} onChange={e => setForm(p => ({ ...p, sessionType: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                    {['INDIVIDUAL','GROUP','REFERRAL','PARENT_CONSULT','FOLLOW_UP'].map(t => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Follow-up Date</label>
                  <input type="date" value={form.followUpDate || ''} onChange={e => setForm(p => ({ ...p, followUpDate: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Concern</label>
                  <textarea value={form.concern || ''} onChange={e => setForm(p => ({ ...p, concern: e.target.value }))}
                    rows={2} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Confidential Notes</label>
                  <textarea value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                    rows={3} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none" />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Referred To (User ID) *</label>
                  <input value={form.referredTo || ''} onChange={e => setForm(p => ({ ...p, referredTo: e.target.value }))}
                    placeholder="Counselor user ID…"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Priority</label>
                  <select value={form.priority || 'MEDIUM'} onChange={e => setForm(p => ({ ...p, priority: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                    {['LOW','MEDIUM','HIGH','URGENT'].map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Reason *</label>
                  <textarea value={form.reason || ''} onChange={e => setForm(p => ({ ...p, reason: e.target.value }))}
                    rows={3} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none" />
                </div>
              </>
            )}
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button onClick={() => { setShowForm(false); setForm({}); }} className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        {(['records', 'referrals'] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`px-4 py-2.5 text-sm font-medium capitalize border-b-2 transition-colors ${activeTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
            {tab === 'records' ? `Session Records (${records.length})` : `Referrals (${referrals.length})`}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div>
      ) : activeTab === 'records' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Student</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Date</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Type</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Counselor</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Concern</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Follow-up</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map(r => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{r.firstName} {r.lastName}</td>
                  <td className="px-4 py-2.5 text-slate-600 tabular-nums">{r.sessionDate}</td>
                  <td className="px-4 py-2.5 text-slate-500">{r.sessionType.replace('_', ' ')}</td>
                  <td className="px-4 py-2.5 text-slate-500">{r.counselorName}</td>
                  <td className="px-4 py-2.5 text-slate-600 max-w-xs truncate">{r.concern === '[CONFIDENTIAL]' ? <span className="text-xs text-slate-400 italic">Confidential</span> : r.concern}</td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">{r.followUpDate || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {records.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No session records.</div>}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Student</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Date</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Priority</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Status</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Referred By</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Counselor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {referrals.map(r => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{r.firstName} {r.lastName}</td>
                  <td className="px-4 py-2.5 text-slate-600 tabular-nums">{r.referralDate}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${priorityColor(r.priority)}`}>{r.priority}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColor(r.status)}`}>{r.status.replace('_', ' ')}</span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">{r.referredByName}</td>
                  <td className="px-4 py-2.5 text-slate-500">{r.counselorName}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {referrals.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No referrals.</div>}
        </div>
      )}
    </div>
  );
};

export default GuidancePage;
