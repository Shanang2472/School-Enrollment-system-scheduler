import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { DocumentRequest } from '../types';

const DOCUMENT_TYPES = [
  'Form 137 / SF10', 'Report Card (SF9)', 'Certificate of Enrollment',
  'Certificate of Good Moral Character', 'Transfer Credentials',
  'Diploma', 'Transcript of Records', 'Other',
];

const DocumentRequestsPage: React.FC = () => {
  const [requests, setRequests] = useState<DocumentRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({ copies: 1 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    const data = await db.getDocumentRequests(undefined, statusFilter || undefined);
    setRequests(data);
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSubmit = async () => {
    if (!form.studentId || !form.documentType) { setError('Student ID and document type are required'); return; }
    setSaving(true); setError('');
    try {
      await db.submitDocumentRequest(form);
      setShowForm(false);
      setForm({ copies: 1 });
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const handleUpdateStatus = async (id: string, status: string) => {
    try {
      await db.updateDocumentRequestStatus({ id, status });
      await loadData();
    } catch (e: any) { setError(e.message); }
  };

  const statusColors: Record<string, string> = {
    PENDING: 'bg-amber-100 text-amber-700',
    PROCESSING: 'bg-blue-100 text-blue-700',
    READY: 'bg-teal-100 text-teal-700',
    RELEASED: 'bg-emerald-100 text-emerald-700',
    CANCELLED: 'bg-slate-100 text-slate-500',
  };

  const nextStatuses: Record<string, string[]> = {
    PENDING: ['PROCESSING', 'CANCELLED'],
    PROCESSING: ['READY', 'CANCELLED'],
    READY: ['RELEASED'],
    RELEASED: [],
    CANCELLED: [],
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-5 gap-3">
        {['PENDING','PROCESSING','READY','RELEASED','CANCELLED'].map(s => (
          <div key={s} className="bg-white rounded-xl border border-slate-200 p-3 text-center">
            <p className="text-xs text-slate-500">{s}</p>
            <p className="text-xl font-bold text-slate-800">{requests.filter(r => r.status === s).length}</p>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="flex gap-2 items-center">
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
          <option value="">All statuses</option>
          {['PENDING','PROCESSING','READY','RELEASED','CANCELLED'].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <div className="flex-1" />
        <button onClick={() => { setForm({ copies: 1 }); setShowForm(true); }}
          className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
          + New Request
        </button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {showForm && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-4">New Document Request</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Student ID *</label>
              <input value={form.studentId || ''} onChange={e => setForm(p => ({ ...p, studentId: e.target.value }))}
                placeholder="Student ID…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Document Type *</label>
              <select value={form.documentType || ''} onChange={e => setForm(p => ({ ...p, documentType: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                <option value="">Select type…</option>
                {DOCUMENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Copies</label>
              <input type="number" min={1} max={10} value={form.copies || 1} onChange={e => setForm(p => ({ ...p, copies: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Purpose</label>
              <input value={form.purpose || ''} onChange={e => setForm(p => ({ ...p, purpose: e.target.value }))}
                placeholder="Purpose of request…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={handleSubmit} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Submitting…' : 'Submit Request'}
            </button>
            <button onClick={() => { setShowForm(false); setForm({ copies: 1 }); }} className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50">Cancel</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Student</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Document</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Copies</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Purpose</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Date</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Status</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map(r => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">
                    {r.firstName} {r.lastName}
                    <div className="text-xs text-slate-400">{r.lrn}</div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">{r.documentType}</td>
                  <td className="px-4 py-2.5 text-center text-slate-600">{r.copies}</td>
                  <td className="px-4 py-2.5 text-slate-500 max-w-xs truncate">{r.purpose || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">{r.requestDate}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColors[r.status]}`}>{r.status}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex gap-1">
                      {(nextStatuses[r.status] || []).map(next => (
                        <button key={next} onClick={() => handleUpdateStatus(r.id, next)}
                          className="text-xs px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-medium transition-colors">
                          {next}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {requests.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No document requests found.</div>}
        </div>
      )}
    </div>
  );
};

export default DocumentRequestsPage;
