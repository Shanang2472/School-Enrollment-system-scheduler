import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { Classroom, Asset, MaintenanceRequest } from '../types';

const FacilitiesPage: React.FC = () => {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [requests, setRequests] = useState<MaintenanceRequest[]>([]);
  const [activeTab, setActiveTab] = useState<'classrooms' | 'assets' | 'requests'>('classrooms');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formType, setFormType] = useState<'classroom' | 'asset' | 'request'>('classroom');
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [cls, ast, req] = await Promise.all([db.getClassrooms(), db.getAssets(), db.getMaintenanceRequests()]);
    setClassrooms(cls);
    setAssets(ast);
    setRequests(req);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSave = async () => {
    setSaving(true); setError('');
    try {
      const action = formType === 'classroom' ? 'save_classroom' : formType === 'asset' ? 'save_asset' : 'submit_request';
      await db.saveFacility({ action, ...form });
      setShowForm(false);
      setForm({});
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const statusColor = (s: string) =>
    s === 'PENDING' ? 'bg-amber-100 text-amber-700' :
    s === 'IN_PROGRESS' ? 'bg-blue-100 text-blue-700' :
    s === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' :
    'bg-slate-100 text-slate-500';

  const priorityColor = (p: string) =>
    p === 'URGENT' ? 'bg-red-100 text-red-700' :
    p === 'HIGH' ? 'bg-orange-100 text-orange-700' :
    p === 'MEDIUM' ? 'bg-amber-100 text-amber-700' :
    'bg-slate-100 text-slate-500';

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: 'Classrooms', value: classrooms.length },
          { label: 'Assets', value: assets.reduce((s, a) => s + a.quantity, 0) },
          { label: 'Pending Requests', value: requests.filter(r => r.status === 'PENDING').length },
          { label: 'In Progress', value: requests.filter(r => r.status === 'IN_PROGRESS').length },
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
          {(['classrooms', 'assets', 'requests'] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`px-4 py-2.5 text-sm font-medium capitalize border-b-2 transition-colors ${activeTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
        <button onClick={() => { setFormType(activeTab === 'classrooms' ? 'classroom' : activeTab === 'assets' ? 'asset' : 'request'); setForm({}); setShowForm(true); }}
          className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
          + Add {activeTab === 'classrooms' ? 'Classroom' : activeTab === 'assets' ? 'Asset' : 'Request'}
        </button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {showForm && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-4">
            {formType === 'classroom' ? 'Add Classroom' : formType === 'asset' ? 'Add Asset' : 'Submit Maintenance Request'}
          </h3>
          {formType === 'classroom' && (
            <div className="grid grid-cols-2 gap-3">
              {[{ label: 'Room Name *', key: 'name' }, { label: 'Room Number', key: 'roomNumber' }].map(f => (
                <div key={f.key}>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">{f.label}</label>
                  <input value={form[f.key] || ''} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                </div>
              ))}
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Room Type</label>
                <select value={form.roomType || 'CLASSROOM'} onChange={e => setForm(p => ({ ...p, roomType: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                  {['CLASSROOM','LABORATORY','LIBRARY','OFFICE','CLINIC','OTHER'].map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Capacity</label>
                <input type="number" value={form.capacity || 40} onChange={e => setForm(p => ({ ...p, capacity: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
              </div>
            </div>
          )}
          {formType === 'asset' && (
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Asset Name *', key: 'name' },
                { label: 'Asset Code *', key: 'assetCode' },
                { label: 'Category', key: 'category' },
                { label: 'Serial Number', key: 'serialNumber' },
              ].map(f => (
                <div key={f.key}>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">{f.label}</label>
                  <input value={form[f.key] || ''} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
                </div>
              ))}
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Condition</label>
                <select value={form.condition || 'GOOD'} onChange={e => setForm(p => ({ ...p, condition: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                  {['GOOD','FAIR','POOR','DISPOSED'].map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Quantity</label>
                <input type="number" value={form.quantity || 1} onChange={e => setForm(p => ({ ...p, quantity: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
              </div>
            </div>
          )}
          {formType === 'request' && (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Title *</label>
                <input value={form.title || ''} onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Description *</label>
                <textarea value={form.description || ''} onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
                  rows={3} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Priority</label>
                <select value={form.priority || 'MEDIUM'} onChange={e => setForm(p => ({ ...p, priority: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                  {['LOW','MEDIUM','HIGH','URGENT'].map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            </div>
          )}
          <div className="flex gap-2 mt-4">
            <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button onClick={() => { setShowForm(false); setForm({}); }} className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50">Cancel</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div>
      ) : activeTab === 'classrooms' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Room</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Building</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Type</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Capacity</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Floor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classrooms.map(c => (
                <tr key={c.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{c.name} {c.roomNumber ? `(${c.roomNumber})` : ''}</td>
                  <td className="px-4 py-2.5 text-slate-600">{c.buildingName || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-500">{c.roomType}</td>
                  <td className="px-4 py-2.5 text-center text-slate-700">{c.capacity}</td>
                  <td className="px-4 py-2.5 text-slate-500">{c.floor ? `Floor ${c.floor}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {classrooms.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No classrooms registered.</div>}
        </div>
      ) : activeTab === 'assets' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Asset</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Code</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Category</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Location</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Condition</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assets.map(a => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{a.name}</td>
                  <td className="px-4 py-2.5 text-slate-500 font-mono text-xs">{a.assetCode}</td>
                  <td className="px-4 py-2.5 text-slate-500">{a.category}</td>
                  <td className="px-4 py-2.5 text-slate-500">{a.classroomName || '—'}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      a.condition === 'GOOD' ? 'bg-emerald-100 text-emerald-700' :
                      a.condition === 'FAIR' ? 'bg-amber-100 text-amber-700' :
                      a.condition === 'POOR' ? 'bg-orange-100 text-orange-700' :
                      'bg-slate-100 text-slate-500'
                    }`}>{a.condition}</span>
                  </td>
                  <td className="px-4 py-2.5 text-center text-slate-700">{a.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {assets.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No assets registered.</div>}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Title</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Location</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Priority</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Status</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Date</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Requested By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map(r => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{r.title}</td>
                  <td className="px-4 py-2.5 text-slate-500">{r.classroomName || r.assetName || '—'}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${priorityColor(r.priority)}`}>{r.priority}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColor(r.status)}`}>{r.status.replace('_', ' ')}</span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">{r.requestDate}</td>
                  <td className="px-4 py-2.5 text-slate-500">{r.requestedByName}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {requests.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No maintenance requests.</div>}
        </div>
      )}
    </div>
  );
};

export default FacilitiesPage;
