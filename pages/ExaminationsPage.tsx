import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { Examination, ExamResult } from '../types';
import QuestionnaireBuilder from '../components/QuestionnaireBuilder';

const toFiniteNumber = (value: unknown): number | null => {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const isPublishedExam = (value: unknown): boolean => value === true || Number(value) === 1;

interface ExaminationsPageProps {
  schoolYear: string;
}

const ExaminationsPage: React.FC<ExaminationsPageProps> = ({ schoolYear }) => {
  const [exams, setExams]               = useState<Examination[]>([]);
  const [results, setResults]           = useState<ExamResult[]>([]);
  const [subjects, setSubjects]         = useState<any[]>([]);
  const [sections, setSections]         = useState<any[]>([]);
  const [selectedExam, setSelectedExam] = useState<Examination | null>(null);
  const [activeTab, setActiveTab]       = useState<'list' | 'results' | 'submissions'>('list');
  const [loading, setLoading]           = useState(true);
  const [showForm, setShowForm]         = useState(false);
  const [form, setForm]                 = useState<Record<string, any>>({ quarter: 1, examType: 'PERIODICAL', totalPoints: 100, totalItems: 50 });
  const [saving, setSaving]             = useState(false);
  const [deleting, setDeleting]         = useState<string | null>(null);
  const [error, setError]               = useState('');
  const [builderExam, setBuilderExam]   = useState<any | null>(null);
  const [submissions, setSubmissions]   = useState<any[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [exs, acad, secs] = await Promise.all([
      db.getExaminations(schoolYear),
      db.getAcademicData(schoolYear),
      db.getSections(schoolYear),
    ]);
    setExams(exs as Examination[]);
    setSubjects(acad.subjects || []);
    setSections(secs);
    setLoading(false);
  }, [schoolYear]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleSelectExam = async (exam: Examination) => {
    setSelectedExam(exam);
    setActiveTab('results');
    const res = await db.getExamResults(exam.id);
    setResults(res);
  };

  const handleViewSubmissions = async (exam: Examination) => {
    setSelectedExam(exam);
    setActiveTab('submissions');
    const subs = await db.getExamSubmissions(exam.id);
    setSubmissions(subs);
  };

  const resultScores = results
    .map(result => toFiniteNumber(result.score))
    .filter((score): score is number => score !== null);
  const averageScore = resultScores.length > 0
    ? resultScores.reduce((total, score) => total + score, 0) / resultScores.length
    : null;

  const handleSaveExam = async () => {
    setSaving(true); setError('');
    try {
      await db.saveExamination({ ...form, schoolYear });
      setShowForm(false);
      setForm({ quarter: 1, examType: 'PERIODICAL', totalPoints: 100, totalItems: 50 });
      await loadData();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  const handleDeleteExam = async (id: string) => {
    if (!confirm('Delete this exam? This cannot be undone.')) return;
    setDeleting(id);
    try {
      await db.deleteExamination(id);
      await loadData();
      if (selectedExam?.id === id) setSelectedExam(null);
    } catch (e: any) { setError(e.message || 'Delete failed'); }
    setDeleting(null);
  };

  const handleTogglePublish = async (exam: Examination) => {
    try {
      const isPublished = isPublishedExam(exam.isPublished);
      await db.saveExamination({
        id: exam.id, schoolYear: exam.schoolYear, gradeLevel: exam.gradeLevel,
        sectionId: exam.sectionId, subjectId: exam.subjectId, quarter: exam.quarter,
        examType: exam.examType, title: exam.title, examDate: exam.examDate,
        duration: exam.duration, totalItems: exam.totalItems, totalPoints: exam.totalPoints,
        instructions: (exam as any).instructions,
        isPublished: !isPublished,
      });
      await loadData();
    } catch (e: any) { setError(e.message); }
  };

  const gradeLevels = ['Kindergarten','Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6','Grade 7','Grade 8','Grade 9','Grade 10'];

  const statusBadge = (exam: Examination) => {
    if (isPublishedExam(exam.isPublished)) {
      const now = new Date();
      const open  = (exam as any).openAt  ? new Date((exam as any).openAt)  : null;
      const close = (exam as any).closeAt ? new Date((exam as any).closeAt) : null;
      if (open && open > now) return <span className="text-[10px] bg-amber-50 text-amber-600 font-semibold px-2 py-0.5 rounded-full border border-amber-200">Scheduled</span>;
      if (close && close < now) return <span className="text-[10px] bg-slate-100 text-slate-500 font-semibold px-2 py-0.5 rounded-full border border-slate-200">Closed</span>;
      return <span className="text-[10px] bg-emerald-50 text-emerald-600 font-semibold px-2 py-0.5 rounded-full border border-emerald-200">Open</span>;
    }
    return <span className="text-[10px] bg-slate-100 text-slate-500 font-semibold px-2 py-0.5 rounded-full border border-slate-200">Draft</span>;
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: 'Total Exams', value: exams.length },
          { label: 'Published',   value: exams.filter(e => isPublishedExam(e.isPublished)).length },
          { label: 'With Questions', value: exams.filter(e => e.totalItems > 0).length },
          { label: 'Q1 Exams',   value: exams.filter(e => e.quarter === 1).length },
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
          {(['list', 'results', 'submissions'] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`px-4 py-2.5 text-sm font-medium capitalize border-b-2 transition-colors ${activeTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
              {tab === 'list'        ? 'All Exams' :
               tab === 'results'    ? `Results${selectedExam ? ` — ${selectedExam.title}` : ''}` :
               `Submissions${selectedExam ? ` — ${selectedExam.title}` : ''}`}
            </button>
          ))}
        </div>
        {activeTab === 'list' && (
          <button onClick={() => { setForm({ quarter: 1, examType: 'PERIODICAL', totalPoints: 100, totalItems: 50 }); setShowForm(true); }}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
            + Create Exam
          </button>
        )}
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg">{error}</div>}

      {/* Create Exam Form */}
      {showForm && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Create Examination</h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Title *</label>
              <input value={form.title || ''} onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Q1 Periodical Test — Mathematics Grade 7"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Grade Level *</label>
              <select value={form.gradeLevel || ''} onChange={e => setForm(p => ({ ...p, gradeLevel: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                <option value="">Select grade…</option>
                {gradeLevels.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Subject *</label>
              <select value={form.subjectId || ''} onChange={e => setForm(p => ({ ...p, subjectId: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                <option value="">Select subject…</option>
                {subjects.filter(s => !form.gradeLevel || s.gradeLevel === form.gradeLevel).map((s: any) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Quarter *</label>
              <select value={form.quarter} onChange={e => setForm(p => ({ ...p, quarter: parseInt(e.target.value) }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                {[1,2,3,4].map(q => <option key={q} value={q}>Quarter {q}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Exam Type</label>
              <select value={form.examType} onChange={e => setForm(p => ({ ...p, examType: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                {['PERIODICAL','UNIT_TEST','DIAGNOSTIC','FORMATIVE','PERFORMANCE'].map(t => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Exam Date</label>
              <input type="date" value={form.examDate || ''} onChange={e => setForm(p => ({ ...p, examDate: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Duration (minutes)</label>
              <input type="number" value={form.duration || ''} onChange={e => setForm(p => ({ ...p, duration: e.target.value }))}
                placeholder="e.g. 60"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Section (optional)</label>
              <select value={form.sectionId || ''} onChange={e => setForm(p => ({ ...p, sectionId: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500">
                <option value="">All sections</option>
                {sections.map((s: any) => <option key={s.id} value={s.id}>{s.gradeLevel} — {s.name}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Instructions (shown to students)</label>
              <textarea value={form.instructions || ''} onChange={e => setForm(p => ({ ...p, instructions: e.target.value }))}
                rows={2} placeholder="Read each question carefully…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 resize-none" />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={!!form.isPublished} onChange={e => setForm(p => ({ ...p, isPublished: e.target.checked }))} className="w-4 h-4" />
                Publish to students
              </label>
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={handleSaveExam} disabled={saving} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Create Exam'}
            </button>
            <button onClick={() => setShowForm(false)} className="px-4 py-2 border border-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50">Cancel</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-10"><div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div>
      ) : activeTab === 'list' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Title</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Subject</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Grade</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Q</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Items</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Points</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Status</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exams.map(e => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium text-slate-800 max-w-xs">
                    <p className="truncate">{e.title}</p>
                    <p className="text-[10px] text-slate-400">{e.examDate || '—'} · {e.examType.replace('_', ' ')}</p>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 text-xs">{e.subjectName}</td>
                  <td className="px-4 py-2.5 text-slate-500 text-xs">{e.gradeLevel}</td>
                  <td className="px-4 py-2.5 text-center text-slate-600 font-semibold">{e.quarter}</td>
                  <td className="px-4 py-2.5 text-center text-slate-700">
                    <span className={`font-semibold ${e.totalItems === 0 ? 'text-amber-500' : 'text-slate-700'}`}>{e.totalItems}</span>
                  </td>
                  <td className="px-4 py-2.5 text-center font-semibold text-slate-700">{e.totalPoints}</td>
                  <td className="px-4 py-2.5 text-center">{statusBadge(e)}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-center gap-1 flex-wrap">
                      {/* Build / Edit Questions */}
                      <button onClick={() => setBuilderExam(e)}
                        className="px-2 py-1 text-[10px] font-semibold bg-indigo-50 text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-100 whitespace-nowrap">
                        📝 Questions
                      </button>
                      {/* Toggle publish */}
                      <button onClick={() => handleTogglePublish(e)}
                        className={`px-2 py-1 text-[10px] font-semibold border rounded-lg whitespace-nowrap ${
                          isPublishedExam(e.isPublished)
                            ? 'bg-amber-50 text-amber-600 border-amber-200 hover:bg-amber-100'
                            : 'bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-emerald-100'
                        }`}>
                        {isPublishedExam(e.isPublished) ? '⚠ Unpublish' : '✓ Publish'}
                      </button>
                      {/* Results */}
                      <button onClick={() => handleSelectExam(e)}
                        className="px-2 py-1 text-[10px] font-semibold bg-slate-50 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap">
                        Results
                      </button>
                      {/* Submissions */}
                      <button onClick={() => handleViewSubmissions(e)}
                        className="px-2 py-1 text-[10px] font-semibold bg-blue-50 text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap">
                        Subs
                      </button>
                      {/* Delete */}
                      <button onClick={() => handleDeleteExam(e.id)} disabled={deleting === e.id}
                        className="px-2 py-1 text-[10px] font-semibold bg-red-50 text-red-500 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 whitespace-nowrap">
                        {deleting === e.id ? '…' : 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {exams.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No examinations for {schoolYear}.</div>}
        </div>
      ) : activeTab === 'results' ? (
        <div className="space-y-3">
          {!selectedExam ? (
            <div className="text-center py-10 text-slate-400 text-sm">Select an examination from the list to view results.</div>
          ) : (
            <>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-semibold text-slate-800">{selectedExam.title}</h3>
                    <p className="text-sm text-slate-500">{selectedExam.subjectName} · {selectedExam.gradeLevel} · Quarter {selectedExam.quarter}</p>
                  </div>
                  <div className="text-right text-sm">
                    <span className="font-semibold text-slate-700">Total points: {selectedExam.totalPoints}</span>
                    <br />
                    <span className="text-slate-500 text-xs">
                      Average: {averageScore != null ? averageScore.toFixed(2) : '—'}
                    </span>
                  </div>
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
                    {results.map(r => {
                      const percentage = toFiniteNumber(r.percentage);
                      return (
                        <tr key={r.studentId}>
                          <td className="px-4 py-2.5 font-medium text-slate-800">{r.firstName} {r.lastName}</td>
                          <td className="px-4 py-2.5 text-center font-semibold tabular-nums">{r.score != null ? r.score : '—'}</td>
                          <td className="px-4 py-2.5 text-center tabular-nums">
                            {percentage != null ? (
                              <span className={percentage >= 75 ? 'text-emerald-600' : 'text-red-600'}>
                                {percentage.toFixed(1)}%
                              </span>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500">{r.remarks || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {results.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No results recorded yet.</div>}
              </div>
            </>
          )}
        </div>
      ) : (
        /* Submissions tab */
        <div className="space-y-3">
          {!selectedExam ? (
            <div className="text-center py-10 text-slate-400 text-sm">Select an examination from the list to view online submissions.</div>
          ) : (
            <>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <h3 className="font-semibold text-slate-800">{selectedExam.title}</h3>
                <p className="text-sm text-slate-500">{selectedExam.subjectName} · Quarter {selectedExam.quarter}</p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-4 py-2.5 font-medium text-slate-600">Student</th>
                      <th className="text-center px-4 py-2.5 font-medium text-slate-600">Status</th>
                      <th className="text-center px-4 py-2.5 font-medium text-slate-600">Score</th>
                      <th className="text-center px-4 py-2.5 font-medium text-slate-600">%</th>
                      <th className="text-left px-4 py-2.5 font-medium text-slate-600">Submitted At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {submissions.map((s: any) => {
                      const percentage = toFiniteNumber(s.percentage);
                      return (
                        <tr key={s.id}>
                          <td className="px-4 py-2.5 font-medium text-slate-800">{s.firstName} {s.lastName}</td>
                          <td className="px-4 py-2.5 text-center">
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                              s.status === 'SUBMITTED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                              s.status === 'GRADED'    ? 'bg-blue-50 text-blue-700 border-blue-200' :
                                                         'bg-amber-50 text-amber-700 border-amber-200'
                            }`}>{s.status}</span>
                          </td>
                          <td className="px-4 py-2.5 text-center font-semibold tabular-nums">
                            {s.totalScore != null ? `${s.totalScore} / ${s.totalPoints}` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-center tabular-nums">
                            {percentage != null ? (
                              <span className={percentage >= 75 ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>
                                {percentage.toFixed(1)}%
                              </span>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500 text-xs">{s.submittedAt || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {submissions.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No online submissions yet.</div>}
              </div>
            </>
          )}
        </div>
      )}

      {/* Questionnaire Builder Overlay */}
      {builderExam && (
        <QuestionnaireBuilder
          exam={builderExam}
          onClose={() => setBuilderExam(null)}
          onExamUpdated={loadData}
        />
      )}
    </div>
  );
};

export default ExaminationsPage;
