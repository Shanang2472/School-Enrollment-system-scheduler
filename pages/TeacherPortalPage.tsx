import React, { useEffect, useState, useCallback } from 'react';
import { db } from '../db';
import QuestionnaireBuilder from '../components/QuestionnaireBuilder';

interface Props { schoolYear: string; }

const toFiniteNumber = (value: unknown): number | null => {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const isPublishedExam = (value: unknown): boolean => value === true || Number(value) === 1;

// ─── Types ────────────────────────────────────────────────────────────────────
type MainTab = 'overview' | 'schedule' | 'assignments' | 'advisory' | 'examinations';

interface TeacherPortalProps extends Props {
  userId: string;
}

const TeacherPortalPage: React.FC<TeacherPortalProps> = ({ schoolYear, userId }) => {
  const [data, setData]   = useState<any>(null);
  const [tab, setTab]     = useState<MainTab>('overview');
  const [error, setError] = useState('');

  useEffect(() => {
    db.getPortalData(schoolYear)
      .then(setData)
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load portal'));
  }, [schoolYear]);

  if (error) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700">{error}</div>;
  if (!data)  return <div className="py-12 text-center text-slate-400">Loading teacher portal...</div>;

  const teacher = data.teacher;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-emerald-700 to-teal-700 p-5 text-white">
        <p className="text-xs font-bold uppercase opacity-70">Teacher Portal</p>
        <h2 className="mt-1 text-2xl font-bold">{teacher.name}</h2>
        <p className="mt-2 text-sm opacity-90">{teacher.position} · Employee ID {teacher.employeeId}</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto">
        {([ 'overview','schedule','assignments','advisory','examinations'] as MainTab[]).map(item => (
          <button key={item} onClick={() => setTab(item)}
            className={`px-4 py-2 rounded-lg text-sm font-bold capitalize whitespace-nowrap ${
              tab === item
                ? item === 'examinations' ? 'bg-indigo-600 text-white' : 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}>
            {item === 'examinations' ? '📝 Examinations' : item}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Teaching Loads</p><p className="mt-1 text-2xl font-bold">{data.assignments.length}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Scheduled Classes</p><p className="mt-1 text-2xl font-bold">{data.schedules.length}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Advisory Sections</p><p className="mt-1 text-2xl font-bold">{data.advisorySections.length}</p></div>
        </div>
      )}

      {/* Schedule */}
      {tab === 'schedule' && (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-3 text-left">Time</th><th className="px-3 py-3 text-left">Subject</th><th className="px-3 py-3 text-left">Section</th><th className="px-3 py-3 text-left">Room</th></tr>
            </thead>
            <tbody>
              {data.schedules.map((row: any) => (
                <tr key={row.id} className="border-t">
                  <td className="px-3 py-3">{row.startTime}–{row.endTime}</td>
                  <td className="px-3 py-3 font-semibold">{row.subject}</td>
                  <td className="px-3 py-3">{row.sectionName}</td>
                  <td className="px-3 py-3">{row.room || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.schedules.length === 0 && <p className="text-center py-8 text-slate-400 text-sm">No schedules found.</p>}
        </div>
      )}

      {/* Assignments */}
      {tab === 'assignments' && (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-3 text-left">Subject</th><th className="px-3 py-3 text-left">Section</th><th className="px-3 py-3 text-center">Hours / Week</th></tr>
            </thead>
            <tbody>
              {data.assignments.map((row: any) => (
                <tr key={row.id} className="border-t">
                  <td className="px-3 py-3 font-semibold">{row.subjectName}</td>
                  <td className="px-3 py-3">{row.sectionName}</td>
                  <td className="px-3 py-3 text-center">{row.weeklyHours}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.assignments.length === 0 && <p className="text-center py-8 text-slate-400 text-sm">No teaching assignments found.</p>}
        </div>
      )}

      {/* Advisory */}
      {tab === 'advisory' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {data.advisorySections.map((row: any) => (
            <div key={row.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="font-bold">{row.name}</p>
              <p className="mt-1 text-sm text-slate-500">{row.gradeLevel} · {row.shift} shift · Room {row.room || '-'}</p>
            </div>
          ))}
          {data.advisorySections.length === 0 && <p className="text-slate-400 text-sm">No advisory sections.</p>}
        </div>
      )}

      {/* Examinations */}
      {tab === 'examinations' && (
        <TeacherExaminationsTab
          schoolYear={schoolYear}
          userId={userId}
          assignments={data.assignments}
          sections={data.advisorySections}
        />
      )}
    </div>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
// Teacher Examinations Tab
// ═════════════════════════════════════════════════════════════════════════════
interface TeacherExaminationsTabProps {
  schoolYear: string;
  userId: string;
  assignments: any[];   // teaching assignments — each has subjectId, subjectName, sectionId, sectionName, gradeLevel
  sections: any[];      // advisory sections
}

type ExamSubTab = 'my-exams' | 'create' | 'results' | 'submissions';

const TeacherExaminationsTab: React.FC<TeacherExaminationsTabProps> = ({
  schoolYear, userId, assignments, sections,
}) => {
  const [subTab, setSubTab]           = useState<ExamSubTab>('my-exams');
  const [exams, setExams]             = useState<any[]>([]);
  const [loading, setLoading]         = useState(true);
  const [builderExam, setBuilderExam] = useState<any | null>(null);
  const [selectedExam, setSelectedExam] = useState<any | null>(null);
  const [results, setResults]         = useState<any[]>([]);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [subsLoading, setSubsLoading] = useState(false);
  const [deletingExam, setDeletingExam] = useState<string | null>(null);
  const [error, setError]             = useState('');
  const [saving, setSaving]           = useState(false);

  // ── Create form state ──────────────────────────────────────────────────────
  const [form, setForm] = useState<Record<string, any>>({
    quarter: 1, examType: 'PERIODICAL', totalPoints: 0, totalItems: 0, isPublished: false,
  });

  // ── Load exams for this teacher's subjects/sections ───────────────────────
  const loadExams = useCallback(async () => {
    setLoading(true);
    try {
      // Fetch all exams for the school year — filter client-side by the teacher's
      // subjects / sections so we only show what belongs to them.
      const all = await db.getExaminations(schoolYear);
      const mySubjectIds  = new Set(assignments.map((a: any) => a.subjectId));
      const mySectionIds  = new Set([
        ...assignments.map((a: any) => a.sectionId),
        ...sections.map((s: any) => s.id),
      ]);

      // Show exams that match at least one of this teacher's subjects,
      // and where the section is either unspecified (all sections) or one of theirs.
      const mine = all.filter((e: any) =>
        mySubjectIds.has(e.subjectId) &&
        (!e.sectionId || mySectionIds.has(e.sectionId))
      );
      setExams(mine);
    } catch (e: any) {
      setError(e.message || 'Failed to load exams');
    }
    setLoading(false);
  }, [schoolYear, assignments, sections]);

  useEffect(() => { loadExams(); }, [loadExams]);

  // ── Create exam ────────────────────────────────────────────────────────────
  const handleCreate = async () => {
    setError('');
    if (!form.title?.trim())    { setError('Title is required.');    return; }
    if (!form.subjectId)        { setError('Subject is required.');  return; }
    if (!form.gradeLevel)       { setError('Grade level is required.'); return; }
    if (!form.quarter)          { setError('Quarter is required.');  return; }
    const hasAssignment = assignments.some((assignment: any) =>
      assignment.subjectId === form.subjectId &&
      assignment.gradeLevel === form.gradeLevel &&
      (!form.sectionId || assignment.sectionId === form.sectionId)
    );
    if (!hasAssignment) {
      setError('Choose a subject, grade, and section that match one of your teaching assignments.');
      return;
    }
    setSaving(true);
    try {
      const res = await db.saveExamination({ ...form, schoolYear });
      // Switch to My Exams and open the builder immediately
      await loadExams();
      setSubTab('my-exams');
      setForm({ quarter: 1, examType: 'PERIODICAL', totalPoints: 0, totalItems: 0, isPublished: false });
      // Open question builder on the new exam
      const freshExams = await db.getExaminations(schoolYear);
      const created = freshExams.find((e: any) => e.id === res.id) || { id: res.id, ...form, totalItems: 0, totalPoints: 0 };
      setBuilderExam(created);
    } catch (e: any) {
      setError(e.message || 'Failed to create exam');
    }
    setSaving(false);
  };

  // ── View submissions ───────────────────────────────────────────────────────
  const handleViewSubmissions = async (exam: any) => {
    setSelectedExam(exam);
    setSubTab('submissions');
    setSubsLoading(true);
    try {
      const subs = await db.getExamSubmissions(exam.id);
      setSubmissions(subs);
    } catch { setSubmissions([]); }
    setSubsLoading(false);
  };

  const handleViewResults = async (exam: any) => {
    setSelectedExam(exam);
    setSubTab('results');
    setResultsLoading(true);
    try {
      const examResults = await db.getExamResults(exam.id);
      setResults(examResults);
    } catch (e: any) {
      setError(e.message || 'Failed to load exam results');
    } finally {
      setResultsLoading(false);
    }
  };

  const handleDeleteExam = async (exam: any) => {
    if (!confirm(`Delete "${exam.title}"? This cannot be undone.`)) return;
    setDeletingExam(exam.id);
    setError('');
    try {
      await db.deleteExamination(exam.id);
      await loadExams();
      if (selectedExam?.id === exam.id) {
        setSelectedExam(null);
        setResults([]);
        setSubmissions([]);
        setSubTab('my-exams');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to delete exam');
    } finally {
      setDeletingExam(null);
    }
  };

  // ── Toggle publish ─────────────────────────────────────────────────────────
  const handleTogglePublish = async (exam: any) => {
    try {
      await db.saveExamination({
        id: exam.id, schoolYear: exam.schoolYear, gradeLevel: exam.gradeLevel,
        sectionId: exam.sectionId, subjectId: exam.subjectId, quarter: exam.quarter,
        examType: exam.examType, title: exam.title, examDate: exam.examDate,
        duration: exam.duration, totalItems: exam.totalItems, totalPoints: exam.totalPoints,
        instructions: exam.instructions,
        isPublished: !isPublishedExam(exam.isPublished),
      });
      await loadExams();
    } catch (e: any) { setError(e.message); }
  };

  // ── Unique grade levels from assignments ───────────────────────────────────
  const gradeLevels = [...new Set(assignments.map((a: any) => a.gradeLevel))].filter(Boolean);
  const resultScores = results
    .map(result => toFiniteNumber(result.score))
    .filter((score): score is number => score !== null);
  const averageScore = resultScores.length > 0
    ? resultScores.reduce((total, score) => total + score, 0) / resultScores.length
    : null;

  const statusBadge = (exam: any) => {
    if (!isPublishedExam(exam.isPublished)) return (
      <span className="text-[10px] bg-slate-100 text-slate-500 font-semibold px-2 py-0.5 rounded-full border border-slate-200">Draft</span>
    );
    const now   = new Date();
    const open  = exam.openAt  ? new Date(exam.openAt)  : null;
    const close = exam.closeAt ? new Date(exam.closeAt) : null;
    if (open && open > now) return (
      <span className="text-[10px] bg-amber-50 text-amber-600 font-semibold px-2 py-0.5 rounded-full border border-amber-200">Scheduled</span>
    );
    if (close && close < now) return (
      <span className="text-[10px] bg-slate-100 text-slate-500 font-semibold px-2 py-0.5 rounded-full border border-slate-200">Closed</span>
    );
    return (
      <span className="text-[10px] bg-emerald-50 text-emerald-600 font-semibold px-2 py-0.5 rounded-full border border-emerald-200">Open</span>
    );
  };

  return (
    <>
      {/* Sub-tab bar */}
      <div className="flex gap-2 border-b border-slate-200 pb-0 -mb-1">
        {([
          { key: 'my-exams',    label: 'My Exams' },
          { key: 'create',      label: '+ Create Exam' },
          { key: 'results',     label: `Results${selectedExam ? ` — ${selectedExam.title.slice(0, 20)}…` : ''}` },
          { key: 'submissions', label: `Submissions${selectedExam ? ` — ${selectedExam.title.slice(0, 20)}…` : ''}` },
        ] as { key: ExamSubTab; label: string }[]).map(({ key, label }) => (
          <button key={key} onClick={() => setSubTab(key)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              subTab === key
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}
          <button onClick={() => setError('')} className="ml-3 text-red-400 hover:text-red-600 font-bold">×</button>
        </div>
      )}

      {/* ── My Exams ─────────────────────────────────────────────────────────── */}
      {subTab === 'my-exams' && (
        loading ? (
          <div className="flex justify-center py-10">
            <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : exams.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
            <p className="text-3xl mb-2">📋</p>
            <p className="text-slate-500 text-sm mb-3">You have no exams yet for SY {schoolYear}.</p>
            <button onClick={() => setSubTab('create')}
              className="px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700">
              Create Your First Exam
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600">Exam Title</th>
                  <th className="text-left px-4 py-2.5 font-medium text-slate-600 hidden md:table-cell">Subject / Section</th>
                  <th className="text-center px-4 py-2.5 font-medium text-slate-600">Q</th>
                  <th className="text-center px-4 py-2.5 font-medium text-slate-600">Items</th>
                  <th className="text-center px-4 py-2.5 font-medium text-slate-600">Status</th>
                  <th className="text-center px-4 py-2.5 font-medium text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {exams.map(exam => (
                  <tr key={exam.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800 max-w-xs truncate">{exam.title}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {exam.examType.replace('_', ' ')} · {exam.examDate || 'No date'}
                      </p>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <p className="text-xs text-slate-700">{exam.subjectName}</p>
                      <p className="text-[10px] text-slate-400">{exam.sectionName || 'All sections'} · {exam.gradeLevel}</p>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-700">{exam.quarter}</td>
                    <td className="px-4 py-3 text-center">
                      {exam.totalItems === 0
                        ? <span className="text-amber-500 font-semibold text-xs">No questions</span>
                        : <span className="font-semibold text-slate-700">{exam.totalItems}</span>
                      }
                    </td>
                    <td className="px-4 py-3 text-center">{statusBadge(exam)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1 flex-wrap">
                        {/* Build questions */}
                        <button onClick={() => setBuilderExam(exam)}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-indigo-50 text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-100 whitespace-nowrap flex items-center gap-1">
                          📝 <span>Questions</span>
                        </button>
                        {/* Publish toggle */}
                        <button onClick={() => handleTogglePublish(exam)}
                          className={`px-2.5 py-1.5 text-xs font-semibold border rounded-lg whitespace-nowrap ${
                            isPublishedExam(exam.isPublished)
                              ? 'bg-amber-50 text-amber-600 border-amber-200 hover:bg-amber-100'
                              : 'bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-emerald-100'
                          }`}>
                          {isPublishedExam(exam.isPublished) ? 'Unpublish' : 'Publish'}
                        </button>
                        {/* View submissions */}
                        <button onClick={() => handleViewSubmissions(exam)}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap">
                          Submissions
                        </button>
                        {/* View results */}
                        <button onClick={() => handleViewResults(exam)}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap">
                          Results
                        </button>
                        {String(exam.createdBy) === userId && (
                          <button onClick={() => handleDeleteExam(exam)} disabled={deletingExam === exam.id}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-red-50 text-red-600 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 whitespace-nowrap">
                            {deletingExam === exam.id ? 'Deleting…' : 'Delete'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* ── Create Exam ──────────────────────────────────────────────────────── */}
      {subTab === 'create' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-1">Create New Examination</h3>
          <p className="text-xs text-slate-400 mb-5">
            After creating, the question builder will open automatically so you can add questions right away.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Title */}
            <div className="md:col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Exam Title *</label>
              <input
                value={form.title || ''}
                onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Q1 Periodical Test — Mathematics"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            {/* Subject — only show subjects from this teacher's assignments */}
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Subject *</label>
              <select
                value={form.subjectId || ''}
                onChange={e => {
                  const a = assignments.find((a: any) => a.subjectId === e.target.value);
                  setForm(p => ({
                    ...p,
                    subjectId:  e.target.value,
                    gradeLevel: a?.gradeLevel || p.gradeLevel,
                    sectionId:  a?.sectionId  || '',
                  }));
                }}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                <option value="">Select subject…</option>
                {/* Deduplicate by subjectId */}
                {[...new Map(assignments.map((a: any) => [a.subjectId, a])).values()].map((a: any) => (
                  <option key={a.subjectId} value={a.subjectId}>
                    {a.subjectName} ({a.subjectCode}) — {a.gradeLevel}
                  </option>
                ))}
              </select>
            </div>

            {/* Grade Level */}
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Grade Level *</label>
              <select
                value={form.gradeLevel || ''}
                onChange={e => setForm(p => {
                  const gradeLevel = e.target.value;
                  const sectionMatchesGrade = assignments.some((assignment: any) =>
                    assignment.sectionId === p.sectionId && assignment.gradeLevel === gradeLevel
                  );
                  return {
                    ...p,
                    gradeLevel,
                    sectionId: sectionMatchesGrade ? p.sectionId : '',
                  };
                })}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                <option value="">Select grade…</option>
                {gradeLevels.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>

            {/* Section — only sections this teacher handles */}
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Section</label>
              <select
                value={form.sectionId || ''}
                onChange={e => setForm(p => ({ ...p, sectionId: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                <option value="">All my sections</option>
                {[...new Map(
                  assignments
                    .filter((a: any) => !form.gradeLevel || a.gradeLevel === form.gradeLevel)
                    .map((a: any) => [a.sectionId, a])
                ).values()].map((a: any) => (
                  <option key={a.sectionId} value={a.sectionId}>{a.sectionName} ({a.gradeLevel})</option>
                ))}
              </select>
            </div>

            {/* Quarter */}
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Quarter *</label>
              <select
                value={form.quarter}
                onChange={e => setForm(p => ({ ...p, quarter: parseInt(e.target.value) }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                {[1,2,3,4].map(q => <option key={q} value={q}>Quarter {q}</option>)}
              </select>
            </div>

            {/* Exam Type */}
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Exam Type</label>
              <select
                value={form.examType}
                onChange={e => setForm(p => ({ ...p, examType: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                {['PERIODICAL','UNIT_TEST','DIAGNOSTIC','FORMATIVE','PERFORMANCE'].map(t => (
                  <option key={t} value={t}>{t.replace('_', ' ')}</option>
                ))}
              </select>
            </div>

            {/* Exam Date */}
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Exam Date</label>
              <input
                type="date"
                value={form.examDate || ''}
                onChange={e => setForm(p => ({ ...p, examDate: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            {/* Duration */}
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Duration (minutes)</label>
              <input
                type="number" min="0"
                value={form.duration || ''}
                onChange={e => setForm(p => ({ ...p, duration: e.target.value ? parseInt(e.target.value) : null }))}
                placeholder="e.g. 60"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            {/* Instructions */}
            <div className="md:col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Instructions (shown to students)</label>
              <textarea
                value={form.instructions || ''}
                onChange={e => setForm(p => ({ ...p, instructions: e.target.value }))}
                rows={2}
                placeholder="Read each question carefully and choose the best answer…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500 resize-none"
              />
            </div>

            {/* Publish immediately */}
            <div className="md:col-span-2 flex items-center gap-2">
              <input
                id="publish-now"
                type="checkbox"
                checked={!!form.isPublished}
                onChange={e => setForm(p => ({ ...p, isPublished: e.target.checked }))}
                className="w-4 h-4"
              />
              <label htmlFor="publish-now" className="text-sm text-slate-700 cursor-pointer select-none">
                Publish immediately after creating
              </label>
            </div>
            <p className="md:col-span-2 -mt-2 text-xs text-amber-700">
              Draft exams are hidden from students. Publish the exam after its questions are ready; it must also match their school year, grade, and section.
            </p>
          </div>

          <div className="flex gap-2 mt-5">
            <button
              onClick={handleCreate}
              disabled={saving}
              className="px-5 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
            >
              {saving && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
              {saving ? 'Creating…' : 'Create & Build Questions'}
            </button>
            <button
              onClick={() => { setSubTab('my-exams'); setError(''); }}
              className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── Submissions ──────────────────────────────────────────────────────── */}
      {subTab === 'results' && (
        !selectedExam ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
            <p className="text-slate-400 text-sm">Select an exam from "My Exams" and click Results.</p>
          </div>
        ) : resultsLoading ? (
          <div className="flex justify-center py-8">
            <div className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-start justify-between gap-4">
              <div>
                <h3 className="font-semibold text-slate-800">{selectedExam.title}</h3>
                <p className="text-sm text-slate-500">{selectedExam.subjectName} · {selectedExam.gradeLevel} · Quarter {selectedExam.quarter}</p>
              </div>
              <div className="text-right text-sm">
                <p className="font-semibold text-slate-700">Total points: {selectedExam.totalPoints}</p>
                <p className="text-xs text-slate-500">Average: {averageScore != null ? averageScore.toFixed(2) : '—'}</p>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Student</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">Score</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">%</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {results.map((result: any) => {
                    const percentage = toFiniteNumber(result.percentage);
                    return (
                      <tr key={result.studentId}>
                        <td className="px-4 py-2.5 font-medium text-slate-800">{result.firstName} {result.lastName}</td>
                        <td className="px-4 py-2.5 text-center font-semibold tabular-nums">
                          {result.score != null ? result.score : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-center tabular-nums">
                          {percentage != null ? (
                            <span className={percentage >= 75 ? 'text-emerald-600' : 'text-red-600'}>
                              {percentage.toFixed(1)}%
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">{result.remarks || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {results.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No results recorded yet.</div>}
            </div>
          </div>
        )
      )}

      {/* ── Submissions ──────────────────────────────────────────────────────── */}
      {subTab === 'submissions' && (
        !selectedExam ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
            <p className="text-slate-400 text-sm">Select an exam from "My Exams" and click Submissions.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-start justify-between gap-4">
              <div>
                <h3 className="font-semibold text-slate-800">{selectedExam.title}</h3>
                <p className="text-sm text-slate-500 mt-0.5">
                  {selectedExam.subjectName} · {selectedExam.gradeLevel} · Quarter {selectedExam.quarter}
                </p>
              </div>
              <div className="text-right flex-shrink-0">
                <p className="text-xs text-slate-500">{submissions.length} submission{submissions.length !== 1 ? 's' : ''}</p>
                {submissions.length > 0 && (
                  <p className="text-xs text-slate-400">
                    Avg: {(
                      submissions.filter(s => s.percentage != null).reduce((sum, s) => sum + parseFloat(s.percentage), 0) /
                      (submissions.filter(s => s.percentage != null).length || 1)
                    ).toFixed(1)}%
                  </p>
                )}
              </div>
            </div>

            {subsLoading ? (
              <div className="flex justify-center py-8">
                <div className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-4 py-2.5 font-medium text-slate-600">Student</th>
                      <th className="text-center px-4 py-2.5 font-medium text-slate-600">Status</th>
                      <th className="text-center px-4 py-2.5 font-medium text-slate-600">Score</th>
                      <th className="text-center px-4 py-2.5 font-medium text-slate-600">Percentage</th>
                      <th className="text-left px-4 py-2.5 font-medium text-slate-600 hidden md:table-cell">Submitted At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {submissions.map((s: any) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {s.firstName} {s.lastName}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            s.status === 'SUBMITTED' || s.status === 'GRADED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}>{s.status}</span>
                        </td>
                        <td className="px-4 py-3 text-center font-semibold tabular-nums">
                          {s.totalScore != null
                            ? `${parseFloat(s.totalScore).toFixed(1)} / ${parseFloat(s.totalPoints).toFixed(1)}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-center tabular-nums">
                          {s.percentage != null ? (
                            <span className={`font-bold ${parseFloat(s.percentage) >= 75 ? 'text-emerald-600' : 'text-red-600'}`}>
                              {parseFloat(s.percentage).toFixed(1)}%
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400 hidden md:table-cell">
                          {s.submittedAt
                            ? new Date(s.submittedAt).toLocaleString()
                            : <span className="text-amber-500">Not yet submitted</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {submissions.length === 0 && (
                  <div className="text-center py-10 text-slate-400 text-sm">
                    No students have taken this exam yet.
                  </div>
                )}
              </div>
            )}
          </div>
        )
      )}

      {/* Questionnaire Builder overlay */}
      {builderExam && (
        <QuestionnaireBuilder
          exam={builderExam}
          onClose={() => setBuilderExam(null)}
          onExamUpdated={loadExams}
        />
      )}
    </>
  );
};

export default TeacherPortalPage;
