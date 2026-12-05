import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';

interface ParentPortalPageProps {
  schoolYear: string;
}

type Tab = 'overview' | 'grades' | 'attendance' | 'schedule' | 'announcements' | 'history' | 'documents';

// ── helpers ────────────────────────────────────────────────────────────────
function gradeColor(g: number | null) {
  if (g == null) return 'text-slate-400';
  if (g >= 90) return 'text-emerald-600';
  if (g >= 85) return 'text-blue-600';
  if (g >= 75) return 'text-amber-600';
  return 'text-red-600';
}

function gradeLabel(g: number | null) {
  if (g == null) return '—';
  if (g >= 90) return 'Outstanding';
  if (g >= 85) return 'Very Satisfactory';
  if (g >= 80) return 'Satisfactory';
  if (g >= 75) return 'Fairly Satisfactory';
  return 'Did Not Meet Expectations';
}

function attColor(pct: number) {
  if (pct >= 95) return 'text-emerald-600';
  if (pct >= 90) return 'text-blue-600';
  if (pct >= 80) return 'text-amber-600';
  return 'text-red-600';
}

function formatTime(t: string) {
  if (!t) return '';
  const [h, m] = t.split(':');
  const hour = parseInt(h, 10);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 || 12;
  return `${h12}:${m} ${ampm}`;
}

function formatMonthKey(mk: string) {
  const [y, m] = mk.split('-');
  const names = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${names[parseInt(m, 10) - 1]} ${y}`;
}

const DOC_STATUS_COLOR: Record<string, string> = {
  PENDING:    'bg-amber-100 text-amber-700',
  PROCESSING: 'bg-blue-100 text-blue-700',
  READY:      'bg-teal-100 text-teal-700',
  RELEASED:   'bg-emerald-100 text-emerald-700',
  CANCELLED:  'bg-slate-100 text-slate-500',
};

const DOCUMENT_TYPES = [
  'Form 137 / SF10', 'Report Card (SF9)', 'Certificate of Enrollment',
  'Certificate of Good Moral Character', 'Transfer Credentials', 'Diploma', 'Other',
];

// ── component ──────────────────────────────────────────────────────────────
const ParentPortalPage: React.FC<ParentPortalPageProps> = ({ schoolYear }) => {
  const [data, setData]           = useState<any>(null);
  const [loading, setLoading]     = useState(true);
  const [selectedChild, setSelectedChild] = useState(0);
  const [activeTab, setActiveTab] = useState<Tab>('overview');

  // Document request form
  const [showDocForm, setShowDocForm]   = useState(false);
  const [docType, setDocType]           = useState('');
  const [docPurpose, setDocPurpose]     = useState('');
  const [docCopies, setDocCopies]       = useState(1);
  const [docSaving, setDocSaving]       = useState(false);
  const [docError, setDocError]         = useState('');
  const [docSuccess, setDocSuccess]     = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await db.getParentPortal(schoolYear);
      setData(result);
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  }, [schoolYear]);

  useEffect(() => { load(); }, [load]);

  // ── loading / empty states ────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!data?.children?.length) {
    return (
      <div className="flex flex-col items-center justify-center h-80 gap-3 text-slate-400">
        <svg className="w-14 h-14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
        <p className="text-sm font-semibold">No linked children found</p>
        <p className="text-xs text-center max-w-xs text-slate-400">
          Contact the school administrator to link your child's student record to this account.
        </p>
      </div>
    );
  }

  const children: any[]    = data.children;
  const child              = children[selectedChild];
  const student            = child.student;
  const grades: any[]      = child.grades || [];          // per-subject averages
  const rawGrades: any[]   = child.rawGrades || [];       // per-quarter rows
  const schedules: any[]   = child.schedules || [];
  const attendance: any[]  = child.attendance || [];
  const history: any[]     = child.enrollmentHistory || [];
  const announcements: any[] = child.announcements || [];
  const docRequests: any[] = child.documentRequests || [];

  // ── computed stats ────────────────────────────────────────────────────────
  let totalDays = 0, totalAbsent = 0, totalLate = 0;
  for (const rec of attendance) {
    for (const code of Object.values(rec.dailyCodes || {})) {
      totalDays++;
      if (code === 'A') totalAbsent++;
      if (code === 'TL' || code === 'TC') totalLate++;
    }
  }
  const attendancePct = totalDays > 0
    ? Math.round(((totalDays - totalAbsent) / totalDays) * 100)
    : 100;

  const failingSubjects = grades.filter(g => g.average != null && g.average < 75);
  const unreadAnn = announcements.filter((a: any) => !a.isRead).length;

  // General average across all subjects with an average
  const graded = grades.filter(g => g.average != null);
  const generalAvg = graded.length > 0
    ? (graded.reduce((s: number, g: any) => s + g.average, 0) / graded.length).toFixed(2)
    : null;

  // ── document request handler ──────────────────────────────────────────────
  const handleDocRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docType) { setDocError('Please select a document type'); return; }
    setDocSaving(true); setDocError(''); setDocSuccess('');
    try {
      await db.submitDocumentRequest({
        studentId: student.studentId,
        documentType: docType,
        purpose: docPurpose || null,
        copies: docCopies,
      });
      setDocSuccess('Document request submitted successfully.');
      setDocType(''); setDocPurpose(''); setDocCopies(1);
      setShowDocForm(false);
      await load();
    } catch (err: any) {
      setDocError(err.message || 'Failed to submit request');
    }
    setDocSaving(false);
  };

  // ── tabs config ───────────────────────────────────────────────────────────
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'overview',       label: 'Overview' },
    { id: 'grades',         label: 'Grades' },
    { id: 'attendance',     label: 'Attendance' },
    { id: 'schedule',       label: 'Schedule' },
    { id: 'announcements',  label: 'Announcements', badge: unreadAnn },
    { id: 'history',        label: 'Enrollment History' },
    { id: 'documents',      label: 'Document Requests' },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-4">

      {/* ── Child switcher ───────────────────────────────────────────────── */}
      {children.length > 1 && (
        <div className="flex gap-2 flex-wrap">
          {children.map((c, i) => (
            <button
              key={c.student.studentId}
              onClick={() => { setSelectedChild(i); setActiveTab('overview'); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${
                i === selectedChild
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 bg-white'
              }`}
            >
              <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                i === selectedChild ? 'bg-blue-500' : 'bg-slate-200 text-slate-600'
              }`}>
                {c.student.firstName?.[0]}{c.student.lastName?.[0]}
              </span>
              {c.student.firstName} {c.student.lastName}
            </button>
          ))}
        </div>
      )}

      {/* ── Student header card ──────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-4">
            {/* Avatar */}
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-bold text-white flex-shrink-0 ${
              student.gender === 'Female' ? 'bg-pink-500' : 'bg-blue-500'
            }`}>
              {student.firstName?.[0]}{student.lastName?.[0]}
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {student.lastName}, {student.firstName}
                {student.middleName ? ` ${student.middleName[0]}.` : ''}
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                {student.gradeLevel}
                {student.sectionName ? ` — ${student.sectionName}` : ''}
                {student.sectionRoom ? ` · Room ${student.sectionRoom}` : ''}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                LRN: <span className="font-mono font-semibold">{student.lrn}</span>
                {student.adviserName ? ` · Adviser: ${student.adviserName}` : ''}
                {student.shift ? ` · ${student.shift} Shift` : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${
              student.enrollmentStatus === 'ENROLLED'
                ? 'bg-emerald-100 text-emerald-700'
                : student.enrollmentStatus === 'WITHDRAWN'
                ? 'bg-red-100 text-red-700'
                : 'bg-amber-100 text-amber-700'
            }`}>
              {student.enrollmentStatus}
            </span>
            <span className="text-xs text-slate-400 font-medium">SY {schoolYear}</span>
          </div>
        </div>

        {/* Quick stat strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-100">
          <div className="text-center">
            <p className="text-xs text-slate-500 mb-0.5">Attendance Rate</p>
            <p className={`text-2xl font-bold tabular-nums ${attColor(attendancePct)}`}>{attendancePct}%</p>
            <p className="text-xs text-slate-400">{totalDays - totalAbsent}/{totalDays} days</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-slate-500 mb-0.5">General Average</p>
            <p className={`text-2xl font-bold tabular-nums ${gradeColor(generalAvg ? parseFloat(generalAvg) : null)}`}>
              {generalAvg ?? '—'}
            </p>
            <p className="text-xs text-slate-400">{grades.length} subject{grades.length !== 1 ? 's' : ''}</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-slate-500 mb-0.5">Absences</p>
            <p className={`text-2xl font-bold tabular-nums ${totalAbsent === 0 ? 'text-emerald-600' : totalAbsent >= 5 ? 'text-red-600' : 'text-amber-600'}`}>
              {totalAbsent}
            </p>
            <p className="text-xs text-slate-400">{totalLate} late</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-slate-500 mb-0.5">Subjects Below 75</p>
            <p className={`text-2xl font-bold tabular-nums ${failingSubjects.length === 0 ? 'text-emerald-600' : 'text-red-600'}`}>
              {failingSubjects.length}
            </p>
            <p className="text-xs text-slate-400">
              {failingSubjects.length === 0 ? 'All passing' : 'Need attention'}
            </p>
          </div>
        </div>
      </div>

      {/* ── Tab nav ──────────────────────────────────────────────────────── */}
      <div className="flex gap-0 overflow-x-auto border-b border-slate-200 bg-white rounded-t-xl px-2">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`relative flex items-center gap-1.5 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors flex-shrink-0 ${
              activeTab === tab.id
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {tab.label}
            {tab.badge ? (
              <span className="bg-blue-600 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                {tab.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          TAB: OVERVIEW
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'overview' && (
        <div className="space-y-4">

          {/* Failing subjects alert */}
          {failingSubjects.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <svg className="w-4 h-4 text-red-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <p className="text-sm font-bold text-red-700">
                  {failingSubjects.length} subject{failingSubjects.length > 1 ? 's' : ''} below passing grade
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {failingSubjects.map((s: any) => (
                  <span key={s.subjectName} className="bg-red-100 text-red-700 text-xs font-semibold px-2.5 py-1 rounded-lg">
                    {s.subjectName} — {s.average?.toFixed(2)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Attendance alert */}
          {totalAbsent >= 5 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
              <svg className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <div>
                <p className="text-sm font-bold text-amber-700">Attendance concern</p>
                <p className="text-xs text-amber-600 mt-0.5">
                  {student.firstName} has been absent {totalAbsent} day{totalAbsent > 1 ? 's' : ''} this school year.
                  DepEd policy requires at least 80% attendance.
                </p>
              </div>
            </div>
          )}

          {/* Latest announcements preview */}
          {announcements.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                <h3 className="font-semibold text-slate-800 text-sm">Latest Announcements</h3>
                <button onClick={() => setActiveTab('announcements')} className="text-xs text-blue-600 hover:underline">
                  View all →
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {announcements.slice(0, 3).map((ann: any) => (
                  <div key={ann.id} className={`px-4 py-3 ${!ann.isRead ? 'bg-blue-50/40' : ''}`}>
                    <div className="flex items-start gap-2">
                      {!ann.isRead && <span className="w-2 h-2 rounded-full bg-blue-500 mt-1.5 flex-shrink-0" />}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800 truncate">{ann.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{ann.body}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{new Date(ann.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Grade summary table */}
          {grades.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                <h3 className="font-semibold text-slate-800 text-sm">Grade Summary</h3>
                <button onClick={() => setActiveTab('grades')} className="text-xs text-blue-600 hover:underline">
                  Full report →
                </button>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-100">
                  <tr>
                    <th className="text-left px-4 py-2 font-medium text-slate-600">Subject</th>
                    <th className="text-center px-3 py-2 font-medium text-slate-500">Q1</th>
                    <th className="text-center px-3 py-2 font-medium text-slate-500">Q2</th>
                    <th className="text-center px-3 py-2 font-medium text-slate-500">Q3</th>
                    <th className="text-center px-3 py-2 font-medium text-slate-500">Q4</th>
                    <th className="text-center px-3 py-2 font-medium text-slate-600">Average</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {grades.map((g: any) => (
                    <tr key={g.subjectName} className={g.average != null && g.average < 75 ? 'bg-red-50/50' : ''}>
                      <td className="px-4 py-2 font-medium text-slate-800">
                        {g.subjectName}
                        {g.average != null && g.average < 75 && (
                          <span className="ml-2 text-xs text-red-500">⚠</span>
                        )}
                      </td>
                      {[1,2,3,4].map(q => {
                        const v = g[`q${q}`];
                        return (
                          <td key={q} className={`px-3 py-2 text-center tabular-nums font-medium ${gradeColor(v)}`}>
                            {v ?? <span className="text-slate-300">—</span>}
                          </td>
                        );
                      })}
                      <td className={`px-3 py-2 text-center font-bold tabular-nums ${gradeColor(g.average)}`}>
                        {g.average ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Today's schedule preview */}
          {schedules.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                <h3 className="font-semibold text-slate-800 text-sm">Class Schedule</h3>
                <button onClick={() => setActiveTab('schedule')} className="text-xs text-blue-600 hover:underline">
                  Full schedule →
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {[...schedules].sort((a, b) => a.startTime.localeCompare(b.startTime)).slice(0, 5).map((s: any) => (
                  <div key={s.subject + s.startTime} className="flex items-center justify-between px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono text-slate-400 w-20 flex-shrink-0">{formatTime(s.startTime)}</span>
                      <span className="font-medium text-slate-800 text-sm">{s.subject}</span>
                    </div>
                    <span className="text-xs text-slate-500">{s.teacherName || '—'}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: GRADES
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'grades' && (
        <div className="space-y-4">
          {grades.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 py-16 text-center text-slate-400 text-sm">
              No grades recorded yet for SY {schoolYear}.
            </div>
          ) : (
            <>
              {/* Subject report card table */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="bg-slate-50 px-4 py-3 border-b border-slate-200">
                  <h3 className="font-bold text-slate-800 text-sm">Quarterly Grade Report — SY {schoolYear}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{student.gradeLevel} · {student.sectionName || 'No section'}</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Learning Area / Subject</th>
                        <th className="text-center px-4 py-2.5 font-semibold text-slate-700 w-20">Q1</th>
                        <th className="text-center px-4 py-2.5 font-semibold text-slate-700 w-20">Q2</th>
                        <th className="text-center px-4 py-2.5 font-semibold text-slate-700 w-20">Q3</th>
                        <th className="text-center px-4 py-2.5 font-semibold text-slate-700 w-20">Q4</th>
                        <th className="text-center px-4 py-2.5 font-semibold text-slate-700 w-24">Final Ave.</th>
                        <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Descriptor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {grades.map((g: any) => (
                        <tr key={g.subjectName} className={`${g.average != null && g.average < 75 ? 'bg-red-50' : 'hover:bg-slate-50'} transition-colors`}>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-800">{g.subjectName}</p>
                            {g.learningArea && <p className="text-xs text-slate-400">{g.learningArea}</p>}
                          </td>
                          {[1,2,3,4].map(q => {
                            const v = g[`q${q}`];
                            return (
                              <td key={q} className="px-4 py-3 text-center">
                                {v != null ? (
                                  <span className={`text-sm font-bold tabular-nums ${gradeColor(v)}`}>{v}</span>
                                ) : (
                                  <span className="text-slate-300 text-sm">—</span>
                                )}
                              </td>
                            );
                          })}
                          <td className="px-4 py-3 text-center">
                            <span className={`text-base font-bold tabular-nums ${gradeColor(g.average)}`}>
                              {g.average ?? '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {g.average != null ? (
                              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                                g.average >= 90 ? 'bg-emerald-100 text-emerald-700' :
                                g.average >= 85 ? 'bg-blue-100 text-blue-700' :
                                g.average >= 80 ? 'bg-sky-100 text-sky-700' :
                                g.average >= 75 ? 'bg-amber-100 text-amber-700' :
                                'bg-red-100 text-red-700'
                              }`}>
                                {gradeLabel(g.average)}
                              </span>
                            ) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {generalAvg && (
                      <tfoot className="border-t-2 border-slate-300 bg-slate-50">
                        <tr>
                          <td className="px-4 py-3 font-bold text-slate-800" colSpan={5}>General Average</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`text-lg font-bold tabular-nums ${gradeColor(parseFloat(generalAvg))}`}>
                              {generalAvg}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                              parseFloat(generalAvg) >= 90 ? 'bg-emerald-100 text-emerald-700' :
                              parseFloat(generalAvg) >= 85 ? 'bg-blue-100 text-blue-700' :
                              parseFloat(generalAvg) >= 80 ? 'bg-sky-100 text-sky-700' :
                              parseFloat(generalAvg) >= 75 ? 'bg-amber-100 text-amber-700' :
                              'bg-red-100 text-red-700'
                            }`}>
                              {gradeLabel(parseFloat(generalAvg))}
                            </span>
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              {/* Grading scale legend */}
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
                <p className="text-xs font-bold text-slate-600 mb-2">DepEd Grading Scale</p>
                <div className="flex flex-wrap gap-2 text-xs">
                  {[
                    { range: '90–100', label: 'Outstanding', color: 'bg-emerald-100 text-emerald-700' },
                    { range: '85–89',  label: 'Very Satisfactory', color: 'bg-blue-100 text-blue-700' },
                    { range: '80–84',  label: 'Satisfactory', color: 'bg-sky-100 text-sky-700' },
                    { range: '75–79',  label: 'Fairly Satisfactory', color: 'bg-amber-100 text-amber-700' },
                    { range: 'Below 75', label: 'Did Not Meet Expectations', color: 'bg-red-100 text-red-700' },
                  ].map(s => (
                    <span key={s.range} className={`px-2.5 py-1 rounded-full font-semibold ${s.color}`}>
                      {s.range} — {s.label}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: ATTENDANCE
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'attendance' && (
        <div className="space-y-4">
          {/* Summary cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Total School Days', value: totalDays, color: 'text-slate-800' },
              { label: 'Days Present',      value: totalDays - totalAbsent, color: 'text-emerald-600' },
              { label: 'Days Absent',       value: totalAbsent, color: totalAbsent >= 5 ? 'text-red-600' : 'text-amber-600' },
              { label: 'Days Late',         value: totalLate,  color: totalLate >= 3 ? 'text-orange-600' : 'text-slate-700' },
            ].map(s => (
              <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-4 text-center">
                <p className="text-xs text-slate-500">{s.label}</p>
                <p className={`text-3xl font-bold tabular-nums ${s.color}`}>{s.value}</p>
              </div>
            ))}
          </div>

          {/* Attendance rate bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-semibold text-slate-700">Attendance Rate</span>
              <span className={`text-lg font-bold tabular-nums ${attColor(attendancePct)}`}>{attendancePct}%</span>
            </div>
            <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  attendancePct >= 95 ? 'bg-emerald-500' :
                  attendancePct >= 90 ? 'bg-blue-500' :
                  attendancePct >= 80 ? 'bg-amber-500' : 'bg-red-500'
                }`}
                style={{ width: `${attendancePct}%` }}
              />
            </div>
            <div className="flex justify-between text-xs text-slate-400 mt-1.5">
              <span>0%</span>
              <span className="text-amber-500">80% minimum</span>
              <span>100%</span>
            </div>
          </div>

          {/* Monthly breakdown */}
          {attendance.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 py-14 text-center text-slate-400 text-sm">
              No attendance records for SY {schoolYear}.
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-slate-50 px-4 py-3 border-b border-slate-200">
                <h3 className="font-semibold text-slate-800 text-sm">Monthly Attendance Record</h3>
              </div>
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Month</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">School Days</th>
                    <th className="text-center px-4 py-2.5 font-medium text-emerald-700">Present</th>
                    <th className="text-center px-4 py-2.5 font-medium text-red-700">Absent</th>
                    <th className="text-center px-4 py-2.5 font-medium text-amber-700">Late</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">Rate</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attendance.map((rec: any) => {
                    const codes = Object.values(rec.dailyCodes || {}) as string[];
                    const days    = codes.length;
                    const absent  = codes.filter(c => c === 'A').length;
                    const late    = codes.filter(c => c === 'TL' || c === 'TC').length;
                    const present = days - absent;
                    const pct     = days > 0 ? Math.round((present / days) * 100) : 100;
                    return (
                      <tr key={rec.monthKey} className={absent >= 3 ? 'bg-red-50/40' : ''}>
                        <td className="px-4 py-3 font-semibold text-slate-800">{formatMonthKey(rec.monthKey)}</td>
                        <td className="px-4 py-3 text-center text-slate-600 tabular-nums">{days}</td>
                        <td className="px-4 py-3 text-center text-emerald-600 font-semibold tabular-nums">{present}</td>
                        <td className="px-4 py-3 text-center font-semibold tabular-nums">
                          <span className={absent > 0 ? 'text-red-600' : 'text-slate-300'}>{absent}</span>
                        </td>
                        <td className="px-4 py-3 text-center font-semibold tabular-nums">
                          <span className={late > 0 ? 'text-amber-600' : 'text-slate-300'}>{late}</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`font-bold tabular-nums ${attColor(pct)}`}>{pct}%</span>
                        </td>
                        <td className="px-4 py-3">
                          {absent === 0 ? (
                            <span className="text-xs font-semibold text-emerald-600">Perfect</span>
                          ) : absent >= 5 ? (
                            <span className="text-xs font-semibold text-red-600">⚠ High absence</span>
                          ) : absent >= 3 ? (
                            <span className="text-xs font-semibold text-amber-600">Watch</span>
                          ) : (
                            <span className="text-xs text-slate-400">Normal</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Legend */}
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-3">
            <p className="text-xs font-semibold text-slate-600 mb-1.5">Attendance Codes</p>
            <div className="flex flex-wrap gap-3 text-xs text-slate-600">
              <span><span className="font-bold text-slate-800">P</span> — Present</span>
              <span><span className="font-bold text-red-600">A</span> — Absent</span>
              <span><span className="font-bold text-amber-600">TL</span> — Tardy / Late arrival</span>
              <span><span className="font-bold text-orange-600">TC</span> — Cutting / Left early</span>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: SCHEDULE
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'schedule' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="bg-slate-50 px-4 py-3 border-b border-slate-200">
            <h3 className="font-semibold text-slate-800 text-sm">
              Class Schedule — {student.gradeLevel} · {student.sectionName || 'No section'}
            </h3>
            {student.shift && (
              <p className="text-xs text-slate-500 mt-0.5">{student.shift} Shift</p>
            )}
          </div>
          {schedules.length === 0 ? (
            <div className="py-14 text-center text-slate-400 text-sm">No class schedule available yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Time</th>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Subject</th>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Teacher</th>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Days</th>
                  <th className="text-center px-4 py-2.5 font-medium text-slate-600">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...schedules].sort((a, b) => a.startTime.localeCompare(b.startTime)).map((s: any) => {
                  // Compute duration in minutes
                  const [sh, sm] = s.startTime.split(':').map(Number);
                  const [eh, em] = s.endTime.split(':').map(Number);
                  const mins = (eh * 60 + em) - (sh * 60 + sm);
                  return (
                    <tr key={s.subject + s.startTime} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-slate-700 text-xs whitespace-nowrap">
                        {formatTime(s.startTime)} – {formatTime(s.endTime)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{s.subject}</td>
                      <td className="px-4 py-3 text-slate-600">{s.teacherName || '—'}</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">
                        {Array.isArray(s.days) ? s.days.join(', ') : s.days}
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-slate-500 tabular-nums">
                        {mins > 0 ? `${mins} min` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: ANNOUNCEMENTS
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'announcements' && (
        <div className="space-y-3">
          {announcements.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 py-16 text-center text-slate-400 text-sm">
              No announcements for SY {schoolYear}.
            </div>
          ) : (
            announcements.map((ann: any) => (
              <div key={ann.id} className={`bg-white rounded-xl border transition-all ${!ann.isRead ? 'border-blue-300 shadow-sm' : 'border-slate-200'}`}>
                <div className="flex items-start gap-3 p-4">
                  {!ann.isRead && (
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500 mt-1 flex-shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className={`font-bold text-sm ${!ann.isRead ? 'text-slate-900' : 'text-slate-700'}`}>
                        {ann.title}
                      </h3>
                      <span className="text-xs text-slate-400 flex-shrink-0 tabular-nums">
                        {new Date(ann.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">Posted by: {ann.postedBy}</p>
                    <p className="text-sm text-slate-700 mt-2 leading-relaxed whitespace-pre-line">{ann.body}</p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: ENROLLMENT HISTORY
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'history' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="bg-slate-50 px-4 py-3 border-b border-slate-200">
            <h3 className="font-semibold text-slate-800 text-sm">Enrollment History</h3>
            <p className="text-xs text-slate-500 mt-0.5">Academic progression record for {student.firstName}</p>
          </div>
          {history.length === 0 ? (
            <div className="py-14 text-center text-slate-400 text-sm">No enrollment history available.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.map((h: any, i: number) => (
                <div key={h.schoolYear} className={`flex items-center gap-4 px-4 py-3 ${i === 0 ? 'bg-blue-50/40' : ''}`}>
                  <div className="flex flex-col items-center">
                    <div className={`w-3 h-3 rounded-full border-2 ${i === 0 ? 'border-blue-500 bg-blue-500' : 'border-slate-300 bg-white'}`} />
                    {i < history.length - 1 && <div className="w-0.5 h-6 bg-slate-200 mt-0.5" />}
                  </div>
                  <div className="flex-1 flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <p className={`text-sm font-bold ${i === 0 ? 'text-blue-700' : 'text-slate-800'}`}>
                        SY {h.schoolYear}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {h.gradeLevel}
                        {h.previousSchool ? ` · From: ${h.previousSchool}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        h.status === 'ENROLLED'   ? 'bg-emerald-100 text-emerald-700' :
                        h.status === 'WITHDRAWN'  ? 'bg-red-100 text-red-700' :
                        h.status === 'PROMOTED'   ? 'bg-blue-100 text-blue-700' :
                        'bg-slate-100 text-slate-600'
                      }`}>
                        {h.status}
                      </span>
                      {h.enrolledAt && (
                        <span className="text-xs text-slate-400 tabular-nums">
                          Enrolled: {new Date(h.enrolledAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: DOCUMENT REQUESTS
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'documents' && (
        <div className="space-y-4">

          {/* New request form */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-slate-800 text-sm">Request a Document</h3>
              {!showDocForm && (
                <button
                  onClick={() => setShowDocForm(true)}
                  className="px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700"
                >
                  + New Request
                </button>
              )}
            </div>

            {showDocForm && (
              <form onSubmit={handleDocRequest} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 mb-1 block">Document Type *</label>
                    <select
                      value={docType}
                      onChange={e => setDocType(e.target.value)}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                    >
                      <option value="">— Select document —</option>
                      {DOCUMENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 mb-1 block">Number of Copies</label>
                    <input
                      type="number" min={1} max={10} value={docCopies}
                      onChange={e => setDocCopies(parseInt(e.target.value))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-xs font-semibold text-slate-600 mb-1 block">Purpose</label>
                    <input
                      value={docPurpose}
                      onChange={e => setDocPurpose(e.target.value)}
                      placeholder="e.g. Scholarship application, transfer to another school…"
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
                {docError && <p className="text-xs text-red-600">{docError}</p>}
                {docSuccess && <p className="text-xs text-emerald-600">{docSuccess}</p>}
                <div className="flex gap-2">
                  <button type="submit" disabled={docSaving} className="px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50">
                    {docSaving ? 'Submitting…' : 'Submit Request'}
                  </button>
                  <button type="button" onClick={() => { setShowDocForm(false); setDocError(''); setDocSuccess(''); }}
                    className="px-4 py-2 border border-slate-200 text-sm rounded-lg hover:bg-slate-50">
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {!showDocForm && (
              <p className="text-xs text-slate-400">
                You can request official school documents for {student.firstName}. Processing time is typically 3–5 school days.
              </p>
            )}
          </div>

          {/* Request history */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-4 py-3 border-b border-slate-200">
              <h3 className="font-semibold text-slate-800 text-sm">Request History</h3>
            </div>
            {docRequests.length === 0 ? (
              <div className="py-14 text-center text-slate-400 text-sm">No document requests yet.</div>
            ) : (
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Document</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">Copies</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Date</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {docRequests.map((r: any, i: number) => (
                    <tr key={i}>
                      <td className="px-4 py-3 font-medium text-slate-800">{r.documentType}</td>
                      <td className="px-4 py-3 text-center text-slate-600">{r.copies}</td>
                      <td className="px-4 py-3 text-slate-500 tabular-nums">
                        {new Date(r.requestDate).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${DOC_STATUS_COLOR[r.status] || 'bg-slate-100 text-slate-600'}`}>
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Info box */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
            <p className="text-xs font-bold text-blue-800 mb-1">Document Request Workflow</p>
            <div className="flex flex-wrap gap-2 items-center text-xs text-blue-700">
              {['PENDING', '→', 'PROCESSING', '→', 'READY for pickup', '→', 'RELEASED'].map((s, i) => (
                <span key={i} className={s === '→' ? 'text-blue-400' : 'font-semibold'}>{s}</span>
              ))}
            </div>
            <p className="text-xs text-blue-600 mt-2">
              You will be notified once your document is ready for pickup at the Registrar's Office.
            </p>
          </div>
        </div>
      )}

    </div>
  );
};

export default ParentPortalPage;
