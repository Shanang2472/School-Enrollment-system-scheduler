import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { PersonnelProfile, LeaveRecord } from '../types';

const HRPage: React.FC = () => {
  const [profiles, setProfiles] = useState<PersonnelProfile[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'profiles' | 'leaves'>('profiles');
  const [loading, setLoading] = useState(true);
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [leaveForm, setLeaveForm] = useState<Record<string, any>>({ leaveType: 'SICK' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [profs, lvs, tch] = await Promise.all([db.getPersonnelProfiles(), db.getLeaveRecords(), db.getTeachers()]);
    setProfiles(profs);
    setLeaves(lvs);
    setTeachers(tch);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSubmitLeave = async () => {
    if (!leaveForm.personnelId || !leaveForm.startDate || !leaveForm.endDate) {
      setError('Personnel, start date, and end date are required');
      return;
    }
    setSaving(true); setError('');
    try {
      await db.submitLeaveRequest(leaveForm);
      setShowLeaveForm(false);
      setLeaveForm({ leaveType: 'SICK' });
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const statusColor = (s: string) =>
    s === 'PENDING' ? 'bg-amber-100 text-amber-700' :
    s === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' :
    s === 'DENIED' ? 'bg-red-100 text-red-700' :
    'bg-slate-100 text-slate-500';

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: 'Total Personnel', value: teachers.length },
          { label: 'HR Profiles', value: profiles.length },
          { label: 'Pending Leaves', value: leaves.filter(l => l.status === 'PENDING').length },
          { label: 'Approved Leaves', value: leaves.filter(l => l.status === 'APPROVED').length },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-4 text-center">
            <p className="text-xs text-slate-500">{s.label}</p>
            <p className="text-2xl font-bold text-slate-800">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between border-b border-slate-200">
        <div className="flex">
          {(['profiles', 'leaves'] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`px-4 py-2.5 text-sm font-medium capitalize border-b-2 transition-colors ${activeTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
              {tab === 'profiles' ? 'Personnel Profiles' : 'Leave Records'}
            </button>
          ))}
        </div>
        {activeTab === 'leaves' && (
          <button onClick={() => setShowLeaveForm(true)} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
            + Submit Leave
          </button>
        )}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {showLeaveForm && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Submit Leave Request</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Personnel *</label>
              <select value={leaveForm.personnelId || ''} onChange={e => setLeaveForm(p => ({ ...p, personnelId: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                <option value="">Select personnel…</option>
                {teachers.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Leave Type</label>
              <select value={leaveForm.leaveType || 'SICK'} onChange={e => setLeaveForm(p => ({ ...p, leaveType: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                {['SICK','VACATION','MATERNITY','PATERNITY','STUDY','OTHER'].map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Start Date *</label>
              <input type="date" value={leaveForm.startDate || ''} onChange={e => setLeaveForm(p => ({ ...p, startDate: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">End Date *</label>
              <input type="date" value={leaveForm.endDate || ''} onChange={e => setLeaveForm(p => ({ ...p, endDate: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div className="col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Reason</label>
              <textarea value={leaveForm.reason || ''} onChange={e => setLeaveForm(p => ({ ...p, reason: e.target.value }))}
                rows={2} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none" />
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={handleSubmitLeave} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Submitting…' : 'Submit'}
            </button>
            <button onClick={() => { setShowLeaveForm(false); setLeaveForm({ leaveType: 'SICK' }); }} className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50">Cancel</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div>
      ) : activeTab === 'profiles' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Personnel</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Position</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Appointment</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Salary Grade</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Since</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profiles.map(p => (
                <tr key={p.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{(p as any).name || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-600">{p.position}</td>
                  <td className="px-4 py-2.5 text-slate-500">{p.appointmentType}</td>
                  <td className="px-4 py-2.5 text-slate-500">{p.salaryGrade || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">{p.employmentStart || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {profiles.length === 0 && (
            <div className="text-center py-10 text-slate-400 text-sm">
              No HR profiles configured.
              <p className="text-xs mt-1 text-slate-400">Personnel profiles are linked to teacher records. Use the teacher management section to add teachers, then configure HR details here.</p>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Personnel</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Leave Type</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">From</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">To</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Days</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leaves.map(l => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{l.personnelName || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-600">{l.leaveType}</td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">{l.startDate}</td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">{l.endDate}</td>
                  <td className="px-4 py-2.5 text-center font-semibold tabular-nums">{l.daysCount}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColor(l.status)}`}>{l.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {leaves.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No leave records.</div>}
        </div>
      )}
    </div>
  );
};

export default HRPage;
