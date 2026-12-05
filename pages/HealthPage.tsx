import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { HealthRecord, SF8Row } from '../types';

interface HealthPageProps {
  schoolYear: string;
}

const HealthPage: React.FC<HealthPageProps> = ({ schoolYear }) => {
  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [sf8Data, setSf8Data] = useState<SF8Row[]>([]);
  const [activeTab, setActiveTab] = useState<'records' | 'sf8'>('records');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({ recordType: 'CLINIC_VISIT', schoolYear });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [recs, sf8] = await Promise.all([
      db.getHealthRecords('', schoolYear),
      db.getSF8Data(schoolYear),
    ]);
    setRecords(recs);
    setSf8Data(sf8);
    setLoading(false);
  }, [schoolYear]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSave = async () => {
    setSaving(true); setError('');
    try {
      await db.saveHealthRecord({ ...form, schoolYear });
      setShowForm(false);
      setForm({ recordType: 'CLINIC_VISIT', schoolYear });
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const bmiStatusColor = (status?: string | null) => {
    if (!status) return 'text-slate-400';
    if (status.toLowerCase().includes('obese') || status.toLowerCase().includes('overweight')) return 'text-orange-600';
    if (status.toLowerCase().includes('under')) return 'text-blue-600';
    return 'text-emerald-600';
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: 'Total Visits', value: records.length },
          { label: 'Screenings', value: records.filter(r => r.recordType === 'SCREENING').length },
          { label: 'Incidents', value: records.filter(r => r.recordType === 'INCIDENT').length },
          { label: 'SF8 Records', value: sf8Data.length },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-4 text-center">
            <p className="text-xs text-slate-500">{s.label}</p>
            <p className="text-2xl font-bold text-slate-800">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs + actions */}
      <div className="flex items-center justify-between border-b border-slate-200">
        <div className="flex">
          {(['records', 'sf8'] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${activeTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
              {tab === 'records' ? 'Clinic Records' : 'SF8 — Health & Nutrition'}
            </button>
          ))}
        </div>
        {activeTab === 'records' && (
          <button onClick={() => { setForm({ recordType: 'CLINIC_VISIT', schoolYear }); setShowForm(true); }}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
            + Add Record
          </button>
        )}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {showForm && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-4">New Health Record</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Student ID *</label>
              <input value={form.studentId || ''} onChange={e => setForm(p => ({ ...p, studentId: e.target.value }))}
                placeholder="Student ID…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Date *</label>
              <input type="date" value={form.recordDate || ''} onChange={e => setForm(p => ({ ...p, recordDate: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Record Type</label>
              <select value={form.recordType || 'CLINIC_VISIT'} onChange={e => setForm(p => ({ ...p, recordType: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                {['SCREENING','CLINIC_VISIT','INCIDENT','HEIGHT_WEIGHT','BMI'].map(t => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Height (cm)</label>
              <input type="number" step="0.1" value={form.heightCm || ''} onChange={e => setForm(p => ({ ...p, heightCm: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Weight (kg)</label>
              <input type="number" step="0.1" value={form.weightKg || ''} onChange={e => setForm(p => ({ ...p, weightKg: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">BMI Status</label>
              <input value={form.bmiStatus || ''} onChange={e => setForm(p => ({ ...p, bmiStatus: e.target.value }))}
                placeholder="e.g. Normal, Overweight…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div className="col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Complaint / Findings</label>
              <textarea value={form.complaint || ''} onChange={e => setForm(p => ({ ...p, complaint: e.target.value }))}
                rows={2} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Diagnosis</label>
              <input value={form.diagnosis || ''} onChange={e => setForm(p => ({ ...p, diagnosis: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Treatment</label>
              <input value={form.treatment || ''} onChange={e => setForm(p => ({ ...p, treatment: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Record'}
            </button>
            <button onClick={() => { setShowForm(false); setForm({ recordType: 'CLINIC_VISIT', schoolYear }); }} className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50">
              Cancel
            </button>
          </div>
        </div>
      )}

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
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Height / Weight</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">BMI</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Complaint</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map(r => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{r.firstName} {r.lastName}</td>
                  <td className="px-4 py-2.5 text-slate-600 tabular-nums">{r.recordDate}</td>
                  <td className="px-4 py-2.5 text-slate-500">{r.recordType.replace('_', ' ')}</td>
                  <td className="px-4 py-2.5 text-slate-600 tabular-nums">
                    {r.heightCm ? `${r.heightCm} cm` : '—'} / {r.weightKg ? `${r.weightKg} kg` : '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    {r.bmi ? (
                      <span>
                        <span className="font-semibold tabular-nums">{r.bmi}</span>
                        {r.bmiStatus && <span className={`ml-1 text-xs ${bmiStatusColor(r.bmiStatus)}`}>{r.bmiStatus}</span>}
                      </span>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500 max-w-xs truncate">{r.complaint || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {records.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No clinic records for {schoolYear}.</div>}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Student</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Height</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Weight</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">BMI</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Status</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Vision</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Hearing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sf8Data.map((r: any) => (
                <tr key={r.studentId}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{r.firstName} {r.lastName}</td>
                  <td className="px-4 py-2.5 text-center text-slate-600 tabular-nums">{r.heightCm ? `${r.heightCm} cm` : '—'}</td>
                  <td className="px-4 py-2.5 text-center text-slate-600 tabular-nums">{r.weightKg ? `${r.weightKg} kg` : '—'}</td>
                  <td className="px-4 py-2.5 text-center font-semibold tabular-nums">{r.bmi || '—'}</td>
                  <td className="px-4 py-2.5 text-center">
                    {r.bmiStatus ? <span className={`text-xs font-medium ${bmiStatusColor(r.bmiStatus)}`}>{r.bmiStatus}</span> : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-center text-slate-500">{r.vision || '—'}</td>
                  <td className="px-4 py-2.5 text-center text-slate-500">{r.hearing || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {sf8Data.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No SF8 data for {schoolYear}.</div>}
        </div>
      )}
    </div>
  );
};

export default HealthPage;
