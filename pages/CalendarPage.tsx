import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { CalendarEvent } from '../types';

interface CalendarPageProps {
  schoolYear: string;
  userRole: string;
}

const EVENT_TYPES = ['HOLIDAY','EXAM','SCHOOL_EVENT','MEETING','SUSPENSION','OTHER'] as const;

const eventTypeColors: Record<string, string> = {
  HOLIDAY:      'bg-red-100 text-red-700 border-red-200',
  EXAM:         'bg-orange-100 text-orange-700 border-orange-200',
  SCHOOL_EVENT: 'bg-blue-100 text-blue-700 border-blue-200',
  MEETING:      'bg-purple-100 text-purple-700 border-purple-200',
  SUSPENSION:   'bg-amber-100 text-amber-700 border-amber-200',
  OTHER:        'bg-slate-100 text-slate-600 border-slate-200',
};

const CalendarPage: React.FC<CalendarPageProps> = ({ schoolYear, userRole }) => {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({ eventType: 'SCHOOL_EVENT', affectsAll: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [filterType, setFilterType] = useState('');

  const canManage = ['ADMIN', 'PRINCIPAL'].includes(userRole);

  const loadData = useCallback(async () => {
    setLoading(true);
    const data = await db.getCalendarEvents(schoolYear);
    setEvents(data);
    setLoading(false);
  }, [schoolYear]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSave = async () => {
    if (!form.title || !form.eventDate) { setError('Title and event date are required'); return; }
    setSaving(true); setError('');
    try {
      await db.saveCalendarEvent({ ...form, schoolYear });
      setShowForm(false);
      setForm({ eventType: 'SCHOOL_EVENT', affectsAll: true });
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this calendar event?')) return;
    try {
      await db.saveCalendarEvent({ action: 'delete', id });
      await loadData();
    } catch (e: any) { setError(e.message); }
  };

  const filtered = filterType ? events.filter(e => e.eventType === filterType) : events;

  // Group by month
  const byMonth: Record<string, CalendarEvent[]> = {};
  for (const e of filtered) {
    const monthKey = e.eventDate.substring(0, 7);
    if (!byMonth[monthKey]) byMonth[monthKey] = [];
    byMonth[monthKey].push(e);
  }

  const formatMonth = (key: string) => {
    const d = new Date(key + '-01');
    return d.toLocaleDateString('en-PH', { year: 'numeric', month: 'long' });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {EVENT_TYPES.map(et => (
          <div key={et} className="bg-white rounded-xl border border-slate-200 p-3 text-center">
            <p className="text-xs text-slate-500">{et.replace('_', ' ')}</p>
            <p className="text-xl font-bold text-slate-800">{events.filter(e => e.eventType === et).length}</p>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="flex gap-2 items-center">
        <select value={filterType} onChange={e => setFilterType(e.target.value)}
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
          <option value="">All event types</option>
          {EVENT_TYPES.map(et => <option key={et} value={et}>{et.replace('_', ' ')}</option>)}
        </select>
        <div className="flex-1" />
        {canManage && (
          <button onClick={() => setShowForm(true)} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
            + Add Event
          </button>
        )}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {showForm && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Add Calendar Event</h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Title *</label>
              <input value={form.title || ''} onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                placeholder="Event title…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Event Date *</label>
              <input type="date" value={form.eventDate || ''} onChange={e => setForm(p => ({ ...p, eventDate: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">End Date (optional)</label>
              <input type="date" value={form.endDate || ''} onChange={e => setForm(p => ({ ...p, endDate: e.target.value || null }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Event Type</label>
              <select value={form.eventType} onChange={e => setForm(p => ({ ...p, eventType: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                {EVENT_TYPES.map(et => <option key={et} value={et}>{et.replace('_', ' ')}</option>)}
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={!!form.affectsAll} onChange={e => setForm(p => ({ ...p, affectsAll: e.target.checked }))} className="w-4 h-4" />
                Affects all students / staff
              </label>
            </div>
            <div className="col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Description</label>
              <textarea value={form.description || ''} onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
                rows={2} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none" />
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Event'}
            </button>
            <button onClick={() => { setShowForm(false); setForm({ eventType: 'SCHOOL_EVENT', affectsAll: true }); }} className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50">Cancel</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div>
      ) : Object.keys(byMonth).length === 0 ? (
        <div className="text-center py-16 text-slate-400 text-sm">No calendar events for SY {schoolYear}.</div>
      ) : (
        <div className="space-y-5">
          {Object.entries(byMonth).sort(([a], [b]) => a.localeCompare(b)).map(([monthKey, monthEvents]) => (
            <div key={monthKey}>
              <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2 px-1">{formatMonth(monthKey)}</h3>
              <div className="space-y-2">
                {monthEvents.map(e => (
                  <div key={e.id} className={`bg-white rounded-xl border p-4 ${eventTypeColors[e.eventType] || 'border-slate-200'}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="text-center min-w-[40px]">
                          <div className="text-xs text-slate-400">{new Date(e.eventDate + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'short' })}</div>
                          <div className="text-xl font-bold text-slate-800 leading-tight">{new Date(e.eventDate + 'T00:00:00').getDate()}</div>
                        </div>
                        <div>
                          <h4 className="font-semibold text-slate-900 text-sm">{e.title}</h4>
                          {e.endDate && e.endDate !== e.eventDate && (
                            <p className="text-xs text-slate-500">Until {e.endDate}</p>
                          )}
                          {e.description && <p className="text-xs text-slate-500 mt-0.5">{e.description}</p>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${eventTypeColors[e.eventType]}`}>
                          {e.eventType.replace('_', ' ')}
                        </span>
                        {canManage && (
                          <button onClick={() => handleDelete(e.id)} className="text-xs text-red-400 hover:text-red-600">
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CalendarPage;
