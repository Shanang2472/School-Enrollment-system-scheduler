import React, { useEffect, useMemo, useState } from 'react';
import { db } from '../db';
import { AcademicSubject, GradeComponent, GradePeriodLock, Section, Student, StudentGrade } from '../types';

interface GradebookPageProps {
  schoolYear: string;
}

const GradebookPage: React.FC<GradebookPageProps> = ({ schoolYear }) => {
  const [sections, setSections] = useState<Section[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<AcademicSubject[]>([]);
  const [components, setComponents] = useState<GradeComponent[]>([]);
  const [grades, setGrades] = useState<StudentGrade[]>([]);
  const [lock, setLock] = useState<GradePeriodLock | null>(null);
  const [sectionId, setSectionId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [quarter, setQuarter] = useState(1);
  const [componentName, setComponentName] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [weight, setWeight] = useState('25');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [sectionRows, studentRows, academic] = await Promise.all([
          db.getSections(schoolYear),
          db.getStudents(schoolYear),
          db.getAcademicData(schoolYear),
        ]);
        setSections(sectionRows);
        setStudents(studentRows);
        setSubjects(academic.subjects || []);
        if (sectionRows[0] && !sectionId) setSectionId(sectionRows[0].id);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Failed to load gradebook');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [schoolYear]);

  const section = sections.find(item => item.id === sectionId);
  const sectionSubjects = useMemo(
    () => subjects.filter(item => item.gradeLevel === section?.gradeLevel),
    [subjects, section],
  );

  useEffect(() => {
    if (!subjectId && sectionSubjects.length > 0) setSubjectId(sectionSubjects[0].id);
  }, [sectionSubjects, subjectId]);

  const loadGrades = async () => {
    if (!sectionId || !subjectId) return;
    setLoading(true);
    setError('');
    try {
      const data = await db.getGrades(schoolYear, sectionId, subjectId, quarter);
      setComponents(data.components || []);
      setLock(data.lock);

      const existing = new Map((data.grades || []).map((item: StudentGrade) => [item.studentId, item]));
      const sectionStudents = students.filter(item => item.sectionId === sectionId);
      setGrades(sectionStudents.map((student) => {
        const saved = existing.get(student.id) as StudentGrade | undefined;
        return {
          id: saved?.id || '',
          studentId: student.id,
          firstName: student.firstName,
          middleName: student.middleName,
          lastName: student.lastName,
          gender: student.gender,
          componentScores: saved?.componentScores || {},
          quarterGrade: saved?.quarterGrade ?? null,
          remarks: saved?.remarks || '',
        };
      }).sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName)));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load grades');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGrades();
  }, [schoolYear, sectionId, subjectId, quarter, students]);

  const calculateQuarterGrade = (row: StudentGrade) => {
    const totalWeight = components.reduce((sum, component) => sum + Number(component.weight), 0);
    if (totalWeight <= 0) return null;
    let weighted = 0;
    components.forEach((component) => {
      const raw = row.componentScores[component.id];
      if (raw === '' || raw === undefined || raw === null) return;
      const score = Number(raw);
      if (Number.isFinite(score) && Number(component.maxScore) > 0) {
        weighted += (score / Number(component.maxScore)) * 100 * Number(component.weight);
      }
    });
    return Math.round((weighted / totalWeight) * 100) / 100;
  };

  const saveComponent = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!sectionId || !subjectId || !componentName.trim()) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      await db.saveGradeRecord({
        action: 'save_component', schoolYear, sectionId, subjectId, quarter,
        name: componentName.trim(), maxScore: Number(maxScore), weight: Number(weight), sortOrder: components.length,
      });
      setComponentName('');
      setSuccess('Grade component saved.');
      await loadGrades();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save component');
    } finally {
      setSaving(false);
    }
  };

  const saveGrades = async () => {
    if (!sectionId || !subjectId) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      await db.saveGradeRecord({
        action: 'save_grades', schoolYear, sectionId, subjectId, quarter,
        grades: grades.map(row => ({
          studentId: row.studentId,
          componentScores: row.componentScores,
          quarterGrade: calculateQuarterGrade(row),
          remarks: row.remarks || '',
        })),
      });
      setSuccess('Student grades saved.');
      await loadGrades();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save grades');
    } finally {
      setSaving(false);
    }
  };

  const setLockStatus = async (status: 'OPEN' | 'LOCKED' | 'APPROVED') => {
    if (!sectionId || !subjectId) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      await db.saveGradeRecord({ action: 'set_lock', schoolYear, sectionId, subjectId, quarter, status });
      setSuccess(status === 'APPROVED' ? 'Grades approved.' : status === 'LOCKED' ? 'Grades locked.' : 'Grades reopened.');
      await loadGrades();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to change grade status');
    } finally {
      setSaving(false);
    }
  };

  const updateScore = (studentId: string, componentId: string, value: string) => {
    setGrades(prev => prev.map(row => row.studentId === studentId
      ? { ...row, componentScores: { ...row.componentScores, [componentId]: value === '' ? '' : Number(value) } }
      : row));
  };
  const updateRemarks = (studentId: string, value: string) => {
    setGrades(prev => prev.map(row => row.studentId === studentId ? { ...row, remarks: value } : row));
  };
  const readonly = lock?.status === 'LOCKED' || lock?.status === 'APPROVED';

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <label className="text-xs font-bold text-slate-600">Section
          <select className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" value={sectionId} onChange={e => setSectionId(e.target.value)}>
            <option value="">Select section</option>
            {sections.map(item => <option key={item.id} value={item.id}>{item.name} - {item.gradeLevel}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">Subject
          <select className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" value={subjectId} onChange={e => setSubjectId(e.target.value)}>
            <option value="">Select subject</option>
            {sectionSubjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">Quarter
          <select className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" value={quarter} onChange={e => setQuarter(Number(e.target.value))}>
            {[1, 2, 3, 4].map(item => <option key={item} value={item}>Quarter {item}</option>)}
          </select>
        </label>
      </div>
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
      {success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{success}</div>}
      <form onSubmit={saveComponent} className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 md:grid-cols-[2fr_1fr_1fr_auto] gap-3 items-end">
        <label className="text-xs font-bold text-slate-600">Component
          <input className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" value={componentName} onChange={e => setComponentName(e.target.value)} placeholder="Written Work" disabled={readonly} />
        </label>
        <label className="text-xs font-bold text-slate-600">Maximum score
          <input type="number" min="1" className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" value={maxScore} onChange={e => setMaxScore(e.target.value)} disabled={readonly} />
        </label>
        <label className="text-xs font-bold text-slate-600">Weight %
          <input type="number" min="0" max="100" className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" value={weight} onChange={e => setWeight(e.target.value)} disabled={readonly} />
        </label>
        <button type="submit" disabled={saving || readonly || !sectionId || !subjectId} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-bold disabled:opacity-50">Add</button>
      </form>
      <div className="flex items-center justify-between gap-3">
        <span className={`text-xs font-bold px-3 py-1.5 rounded-full ${lock?.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' : lock?.status === 'LOCKED' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{lock?.status || 'OPEN'}</span>
        <div className="flex gap-2">
          {(lock?.status === 'LOCKED' || lock?.status === 'APPROVED') ? (
            <button type="button" onClick={() => setLockStatus('OPEN')} disabled={saving} className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-bold">Reopen</button>
          ) : (
            <button type="button" onClick={() => setLockStatus('LOCKED')} disabled={saving || !sectionId || !subjectId} className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-700 text-sm font-bold">Lock Quarter</button>
          )}
          {lock?.status === 'LOCKED' && <button type="button" onClick={() => setLockStatus('APPROVED')} disabled={saving} className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-bold">Approve</button>}
        </div>
      </div>
      <div className="overflow-auto border border-slate-200 rounded-xl bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-3 py-3 sticky left-0 bg-slate-50 min-w-[180px]">Learner</th>
              {components.map(component => <th key={component.id} className="px-2 py-3 text-center min-w-[110px]">{component.name}<br /><span className="normal-case">/{component.maxScore} · {component.weight}%</span></th>)}
              <th className="px-3 py-3 text-center min-w-[90px]">Quarter</th>
              <th className="px-3 py-3 text-left min-w-[160px]">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {grades.map(row => (
              <tr key={row.studentId} className="border-t border-slate-100">
                <td className="px-3 py-2 font-semibold text-slate-700 sticky left-0 bg-white">{row.lastName}, {row.firstName}</td>
                {components.map(component => (
                  <td key={component.id} className="px-2 py-2 text-center">
                    <input type="number" min="0" max={component.maxScore} disabled={readonly} value={row.componentScores[component.id] ?? ''} onChange={e => updateScore(row.studentId, component.id, e.target.value)} className="w-20 border border-slate-300 rounded px-2 py-1 text-center" />
                  </td>
                ))}
                <td className="px-3 py-2 text-center font-bold">{calculateQuarterGrade(row) ?? '-'}</td>
                <td className="px-3 py-2"><input disabled={readonly} value={row.remarks || ''} onChange={e => updateRemarks(row.studentId, e.target.value)} className="w-full border border-slate-300 rounded px-2 py-1" /></td>
              </tr>
            ))}
            {!loading && grades.length === 0 && <tr><td colSpan={components.length + 3} className="px-4 py-8 text-center text-slate-400">No students found in this section.</td></tr>}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={saveGrades} disabled={saving || readonly || !sectionId || !subjectId} className="px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-bold disabled:opacity-50">Save Gradebook</button>
    </div>
  );
};

export default GradebookPage;
