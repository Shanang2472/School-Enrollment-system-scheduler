import React, { useState, useEffect, useCallback } from 'react';
import { db } from '../db';
import { Examination, ExamResult } from '../types';

interface ExaminationsPageProps {
  schoolYear: string;
}

const ExaminationsPage: React.FC<ExaminationsPageProps> = ({ schoolYear }) => {
  const [exams, setExams] = useState<Examination[]>([]);
  const [results, setResults] = useState<ExamResult[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [sections, setSections] = useState<any[]>([]);
  const [selectedExam, setSelectedExam] = useState<Examination | null>(null);
  const [activeTab, setActiveTab] = useState<'list' | 'results'>('list');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({ quarter: 1, examType: 'PERIODICAL', totalPoints: 100, totalItems: 50 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [exs, acad, secs] = await Promise.all([
      db.getExaminations(schoolYear),
      db.getAcademicData(schoolYear),
      db.getSections(schoolYear),
    ]);
    setExams(exs);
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

  const gradeLevels = ['Kindergarten','Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6','Grade 7','Grade 8','Grade 9','Grade 10'];

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: 'Total Exams', value: exams.length },
          { label: 'Published', value: exams.filter(e => e.isPublished).length },
          { label: 'Q1', value: exams.filter(e => e.quarter === 1).length },
          { label: 'Q2', value: exams.filter(e => e.quarter === 2).length },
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
          {(['list', 'results'] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`px-4 py-2.5 text-sm font-medium capitalize border-b-2 transition-colors ${activeTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
              {tab === 'list' ? 'Examinations' : `Results${selectedExam ? ` — ${selectedExam.title}` : ''}`}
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
              <label className="text-xs font-medium text-slate-600 mb-1 block">Total Items</label>
              <input type="number" value={form.totalItems} onChange={e => setForm(p => ({ ...p, totalItems: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Total Points</label>
              <input type="number" value={form.totalPoints} onChange={e => setForm(p => ({ ...p, totalPoints: e.target.value }))}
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
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Type</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-600">Date</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Points</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Published</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-600">Results</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exams.map(e => (
                <tr key={e.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800 max-w-xs truncate">{e.title}</td>
                  <td className="px-4 py-2.5 text-slate-600">{e.subjectName}</td>
                  <td className="px-4 py-2.5 text-slate-500">{e.gradeLevel}</td>
                  <td className="px-4 py-2.5 text-center text-slate-600 font-semibold">{e.quarter}</td>
                  <td className="px-4 py-2.5 text-slate-500 text-xs">{e.examType.replace('_', ' ')}</td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">{e.examDate || '—'}</td>
                  <td className="px-4 py-2.5 text-center text-slate-700 font-semibold">{e.totalPoints}</td>
                  <td className="px-4 py-2.5 text-center">
                    <span className={`w-2 h-2 rounded-full inline-block ${e.isPublished ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                  </td>
                  <td className="px-4 py-2.5 text-center">
                    <button onClick={() => handleSelectExam(e)} className="text-xs text-blue-600 hover:underline">
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {exams.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No examinations for {schoolYear}.</div>}
        </div>
      ) : (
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
                      Average: {results.length > 0 && results.some(r => r.score != null) ?
                        (results.filter(r => r.score != null).reduce((s, r) => s + (r.score || 0), 0) / results.filter(r => r.score != null).length).toFixed(2)
                        : '—'}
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
                    {results.map(r => (
                      <tr key={r.studentId}>
                        <td className="px-4 py-2.5 font-medium text-slate-800">{r.firstName} {r.lastName}</td>
                        <td className="px-4 py-2.5 text-center font-semibold tabular-nums">
                          {r.score != null ? r.score : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-center tabular-nums">
                          {r.percentage != null ? (
                            <span className={r.percentage >= 75 ? 'text-emerald-600' : 'text-red-600'}>
                              {r.percentage.toFixed(1)}%
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">{r.remarks || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {results.length === 0 && <div className="text-center py-10 text-slate-400 text-sm">No results recorded yet.</div>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default ExaminationsPage;
