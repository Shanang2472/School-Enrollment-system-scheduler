import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { Announcement, UserRole } from '../types';

interface AnnouncementsPageProps {
  schoolYear: string;
  userRole: string;
}

const AnnouncementsPage: React.FC<AnnouncementsPageProps> = ({ schoolYear, userRole }) => {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const canManage = ['ADMIN', 'PRINCIPAL'].includes(userRole);

  const loadData = useCallback(async () => {
    setLoading(true);
    const data = await db.getAnnouncements(schoolYear);
    setAnnouncements(data);
    setLoading(false);
  }, [schoolYear]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleCreate = async () => {
    if (!form.title || !form.body) { setError('Title and body are required'); return; }
    setSaving(true); setError('');
    try {
      await db.createAnnouncement({ ...form, schoolYear });
      setShowForm(false);
      setForm({});
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this announcement?')) return;
    try {
      await db.deleteAnnouncement(id);
      await loadData();
    } catch (e: any) { setError(e.message); }
  };

  const handleRead = async (id: string) => {
    await db.markAnnouncementRead(id);
    setAnnouncements(prev => prev.map(a => a.id === id ? { ...a, isRead: true } : a));
  };

  const unreadCount = announcements.filter(a => !a.isRead).length;

  const ROLES = ['ADMIN','PRINCIPAL','ADVISER','TEACHER','STUDENT','PARENT','REGISTRAR','ACCOUNTING','LIBRARIAN','GUIDANCE','NURSE','HR','MAINTENANCE'];

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-slate-800">School Announcements</h2>
          {unreadCount > 0 && (
            <p className="text-sm text-blue-600 font-medium">{unreadCount} unread</p>
          )}
        </div>
        {canManage && (
          <button onClick={() => setShowForm(true)} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
            + New Announcement
          </button>
        )}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {showForm && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Create Announcement</h3>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Title *</label>
              <input value={form.title || ''} onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                placeholder="Announcement title…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Body *</label>
              <textarea value={form.body || ''} onChange={e => setForm(p => ({ ...p, body: e.target.value }))}
                rows={5} placeholder="Announcement content…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Target Role (blank = all)</label>
                <select value={form.targetRole || ''} onChange={e => setForm(p => ({ ...p, targetRole: e.target.value || null }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                  <option value="">All roles</option>
                  {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Target Grade (blank = all)</label>
                <select value={form.targetGrade || ''} onChange={e => setForm(p => ({ ...p, targetGrade: e.target.value || null }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                  <option value="">All grades</option>
                  {['Kindergarten','Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6','Grade 7','Grade 8','Grade 9','Grade 10'].map(g => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={handleCreate} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {saving ? 'Posting…' : 'Post Announcement'}
              </button>
              <button onClick={() => { setShowForm(false); setForm({}); }} className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div>
      ) : announcements.length === 0 ? (
        <div className="text-center py-16 text-slate-400">
          <svg className="w-10 h-10 mx-auto mb-3 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
          </svg>
          <p className="text-sm">No announcements for SY {schoolYear}.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map(ann => (
            <div
              key={ann.id}
              className={`bg-white rounded-xl border transition-all ${!ann.isRead ? 'border-blue-300 shadow-sm' : 'border-slate-200'}`}
              onClick={() => { setExpanded(expanded === ann.id ? null : ann.id); if (!ann.isRead) handleRead(ann.id); }}
            >
              <div className="flex items-start gap-3 px-4 py-3 cursor-pointer">
                {!ann.isRead && (
                  <span className="w-2 h-2 rounded-full bg-blue-500 mt-1.5 flex-shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className={`font-semibold text-slate-900 text-sm ${!ann.isRead ? '' : 'text-slate-700'}`}>{ann.title}</h3>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {ann.targetRole && (
                        <span className="px-1.5 py-0.5 bg-slate-100 text-slate-500 text-xs rounded">{ann.targetRole}</span>
                      )}
                      {ann.targetGrade && (
                        <span className="px-1.5 py-0.5 bg-blue-50 text-blue-500 text-xs rounded">{ann.targetGrade}</span>
                      )}
                      {canManage && (
                        <button
                          onClick={e => { e.stopPropagation(); handleDelete(ann.id); }}
                          className="text-xs text-red-400 hover:text-red-600 ml-1"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 mt-0.5">
                    <span className="text-xs text-slate-400">{ann.postedByUsername}</span>
                    <span className="text-xs text-slate-400">{new Date(ann.createdAt).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
                  </div>
                  {expanded !== ann.id && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-1">{ann.body}</p>
                  )}
                </div>
              </div>
              {expanded === ann.id && (
                <div className="px-4 pb-4 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap border-t border-slate-100 pt-3">
                  {ann.body}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AnnouncementsPage;
