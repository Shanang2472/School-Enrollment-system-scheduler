import React, { useEffect, useMemo, useState } from 'react';
import { db } from '../db';
import { AcademicSubject, Curriculum, CurriculumSubject, GradeLevel, SchoolRoom, Section, Teacher, TeachingAssignment } from '../types';

interface AcademicManagementPageProps {
  schoolYear: string;
}

type AcademicData = {
  subjects: AcademicSubject[];
  curricula: Curriculum[];
  curriculumSubjects: CurriculumSubject[];
  assignments: TeachingAssignment[];
  rooms: SchoolRoom[];
};

const EMPTY_DATA: AcademicData = {
  subjects: [],
  curricula: [],
  curriculumSubjects: [],
  assignments: [],
  rooms: [],
};

const AcademicManagementPage: React.FC<AcademicManagementPageProps> = ({ schoolYear }) => {
  const [data, setData] = useState<AcademicData>(EMPTY_DATA);
  const [sections, setSections] = useState<Section[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [activeTab, setActiveTab] = useState<'curriculum' | 'subjects' | 'assignments' | 'rooms'>('curriculum');
  const [gradeLevel, setGradeLevel] = useState<string>(GradeLevel.G1);
  const [selectedCurriculumId, setSelectedCurriculumId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [subjectForm, setSubjectForm] = useState({
    id: '',
    name: '',
    code: '',
    gradeLevel: GradeLevel.G1 as string,
    learningArea: '',
    description: '',
  });
  const [curriculumForm, setCurriculumForm] = useState({
    name: `K-10 Curriculum ${schoolYear}`,
    version: '2',
  });
  const [assignmentForm, setAssignmentForm] = useState({
    teacherId: '',
    sectionId: '',
    subjectId: '',
    weeklyHours: '5',
  });
  const [roomForm, setRoomForm] = useState({ name: '', building: '', capacity: '' });
  const [hours, setHours] = useState<Record<string, string>>({});

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [academic, sectionRows, teacherRows] = await Promise.all([
        db.getAcademicData(schoolYear),
        db.getSections(schoolYear),
        db.getTeachers(),
      ]);
      setData(academic);
      if (!academic.curricula.some(item => item.id === selectedCurriculumId)) {
        const preferred = academic.curricula.find(item => item.schoolYear === schoolYear && item.status === 'ACTIVE')
          || academic.curricula.find(item => item.schoolYear === schoolYear);
        setSelectedCurriculumId(preferred?.id || '');
      }
      setSections(sectionRows);
      setTeachers(teacherRows);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load academic data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [schoolYear]);

  const curriculum = useMemo(
    () => data.curricula.find(item => item.id === selectedCurriculumId)
      || data.curricula.find(item => item.schoolYear === schoolYear && item.status === 'ACTIVE')
      || data.curricula.find(item => item.schoolYear === schoolYear),
    [data.curricula, schoolYear, selectedCurriculumId],
  );
  const subjectsForGrade = useMemo(
    () => data.subjects.filter(subject => subject.gradeLevel === gradeLevel),
    [data.subjects, gradeLevel],
  );
  const curriculumSubjectIds = useMemo(
    () => new Set(data.curriculumSubjects
      .filter(item => item.curriculumId === curriculum?.id && item.gradeLevel === gradeLevel)
      .map(item => item.subjectId)),
    [data.curriculumSubjects, curriculum, gradeLevel],
  );
  const selectedSection = sections.find(section => section.id === assignmentForm.sectionId);
  const assignmentSubjects = data.subjects.filter(subject => subject.gradeLevel === selectedSection?.gradeLevel);

  const saveSubject = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await db.saveAcademicRecord({ action: 'save_subject', ...subjectForm });
      setSubjectForm({ id: '', name: '', code: '', gradeLevel: GradeLevel.G1, learningArea: '', description: '' });
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save subject');
    }
  };

  const createCurriculum = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const result = await db.saveAcademicRecord({
        action: 'save_curriculum',
        schoolYear,
        name: curriculumForm.name,
        version: curriculumForm.version,
      });
      setSelectedCurriculumId(result.id);
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to create curriculum');
    }
  };

  const activateCurriculum = async () => {
    if (!curriculum) return;
    try {
      await db.saveAcademicRecord({ action: 'activate_curriculum', id: curriculum.id });
      await loadData();
    } catch (activateError) {
      setError(activateError instanceof Error ? activateError.message : 'Failed to activate curriculum');
    }
  };

  const toggleCurriculumSubject = async (subjectId: string) => {
    if (!curriculum) {
      setError('Create a curriculum for this school year first.');
      return;
    }
    const existing = data.curriculumSubjects.find(item =>
      item.curriculumId === curriculum.id && item.gradeLevel === gradeLevel && item.subjectId === subjectId,
    );
    try {
      if (existing) {
        await db.deleteAcademicRecord('curriculum_subject', existing.id);
      } else {
        await db.saveAcademicRecord({
          action: 'set_curriculum_subject',
          curriculumId: curriculum.id,
          subjectId,
          gradeLevel,
          weeklyHours: hours[subjectId] || '',
          isRequired: true,
        });
      }
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to update curriculum');
    }
  };

  const saveAssignment = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await db.saveAcademicRecord({
        action: 'save_assignment',
        ...assignmentForm,
        schoolYear,
        weeklyHours: Number(assignmentForm.weeklyHours),
      });
      setAssignmentForm({ teacherId: '', sectionId: '', subjectId: '', weeklyHours: '5' });
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save assignment');
    }
  };

  const removeAssignment = async (id: string) => {
    if (!window.confirm('Remove this teacher assignment?')) return;
    try {
      await db.deleteAcademicRecord('assignment', id);
      await loadData();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Failed to remove assignment');
    }
  };

  const saveRoom = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await db.saveAcademicRecord({
        action: 'save_room',
        ...roomForm,
        capacity: roomForm.capacity ? Number(roomForm.capacity) : null,
      });
      setRoomForm({ name: '', building: '', capacity: '' });
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save room');
    }
  };

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading curriculum and academic assignments…</div>;
  }

  const tabs = [
    ['curriculum', 'Curriculum'],
    ['subjects', 'Subject Catalog'],
    ['assignments', 'Teacher Assignments'],
    ['rooms', 'Rooms'],
  ] as const;

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h2 className="font-bold text-slate-900">Academic Management</h2>
          <p className="text-xs text-slate-500">Curriculum, configurable subjects and staff assignments · SY {schoolYear}</p>
        </div>
        <div className="flex gap-2">
          {tabs.map(([id, label]) => (
            <button key={id} onClick={() => setActiveTab(id)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${activeTab === id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'curriculum' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Active curriculum</p>
                {curriculum ? (
                  <p className="mt-1 text-sm font-semibold text-slate-900">{curriculum.name} · v{curriculum.version} · {curriculum.status}</p>
                ) : <p className="mt-1 text-sm text-amber-700">No curriculum set up for this school year.</p>}
              </div>
              <div className="flex gap-2">
                {data.curricula.length > 1 && <select aria-label="Select curriculum version" value={curriculum?.id || ''} onChange={event => setSelectedCurriculumId(event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{data.curricula.filter(item => item.schoolYear === schoolYear).map(item => <option key={item.id} value={item.id}>v{item.version} · {item.status}</option>)}</select>}
                {curriculum && curriculum.status !== 'ACTIVE' && <button onClick={activateCurriculum} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white">Activate version</button>}
                <form onSubmit={createCurriculum} className="flex flex-wrap gap-2">
                  <input aria-label="Curriculum name" value={curriculumForm.name} onChange={event => setCurriculumForm({ ...curriculumForm, name: event.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" required />
                  <input aria-label="Curriculum version" value={curriculumForm.version} onChange={event => setCurriculumForm({ ...curriculumForm, version: event.target.value })} className="w-24 rounded-lg border border-slate-200 px-3 py-2 text-sm" required />
                  <button className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white">Create version</button>
                </form>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <label htmlFor="curriculum-grade" className="text-xs font-semibold text-slate-600">Grade level</label>
              <select id="curriculum-grade" value={gradeLevel} onChange={event => setGradeLevel(event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                {Object.values(GradeLevel).filter(level => level === GradeLevel.KINDER || /^Grade ([1-9]|10)$/.test(level)).map(level => <option key={level}>{level}</option>)}
              </select>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Include</th><th className="p-3">Subject</th><th className="p-3">Code</th><th className="p-3">Learning Area</th><th className="p-3">Weekly Hours</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {subjectsForGrade.map(subject => {
                  const membership = data.curriculumSubjects.find(item => item.curriculumId === curriculum?.id && item.subjectId === subject.id && item.gradeLevel === gradeLevel);
                  return <tr key={subject.id}>
                    <td className="p-3"><input type="checkbox" checked={curriculumSubjectIds.has(subject.id)} onChange={() => toggleCurriculumSubject(subject.id)} aria-label={`Include ${subject.name}`} /></td>
                    <td className="p-3 font-medium">{subject.name}</td>
                    <td className="p-3">{subject.code}</td>
                    <td className="p-3">{subject.learningArea || '—'}</td>
                    <td className="p-3"><input type="number" min="0" max="60" step="0.5" value={hours[subject.id] ?? membership?.weeklyHours ?? ''} onChange={event => setHours({ ...hours, [subject.id]: event.target.value })} onBlur={() => {
                      if (membership && hours[subject.id] !== undefined) {
                        db.saveAcademicRecord({ action: 'set_curriculum_subject', curriculumId: curriculum?.id, subjectId: subject.id, gradeLevel, weeklyHours: hours[subject.id], isRequired: true }).then(loadData).catch(saveError => setError(saveError.message));
                      }
                    }} className="w-24 rounded-md border border-slate-200 px-2 py-1" /></td>
                  </tr>;
                })}
                {subjectsForGrade.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-500">No subjects configured for this grade. Add them in Subject Catalog.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'subjects' && (
        <div className="space-y-4">
          <form onSubmit={saveSubject} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-3">
            <input value={subjectForm.name} onChange={event => setSubjectForm({ ...subjectForm, name: event.target.value })} placeholder="Subject name" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" required />
            <input value={subjectForm.code} onChange={event => setSubjectForm({ ...subjectForm, code: event.target.value })} placeholder="Code" className="rounded-lg border border-slate-200 px-3 py-2 text-sm uppercase" required />
            <select value={subjectForm.gradeLevel} onChange={event => setSubjectForm({ ...subjectForm, gradeLevel: event.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{Object.values(GradeLevel).filter(level => level === GradeLevel.KINDER || /^Grade ([1-9]|10)$/.test(level)).map(level => <option key={level}>{level}</option>)}</select>
            <input value={subjectForm.learningArea} onChange={event => setSubjectForm({ ...subjectForm, learningArea: event.target.value })} placeholder="Learning area" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <input value={subjectForm.description} onChange={event => setSubjectForm({ ...subjectForm, description: event.target.value })} placeholder="Description (optional)" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">{subjectForm.id ? 'Update subject' : 'Add subject'}</button>
          </form>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Grade</th><th className="p-3">Code</th><th className="p-3">Subject</th><th className="p-3">Learning Area</th><th className="p-3">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{data.subjects.map(subject => <tr key={subject.id}><td className="p-3">{subject.gradeLevel}</td><td className="p-3">{subject.code}</td><td className="p-3 font-medium">{subject.name}</td><td className="p-3">{subject.learningArea || '—'}</td><td className="p-3"><button onClick={() => { setSubjectForm({ id: subject.id, name: subject.name, code: subject.code, gradeLevel: subject.gradeLevel, learningArea: subject.learningArea || '', description: subject.description || '' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="text-blue-700">Edit</button></td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'assignments' && (
        <div className="space-y-4">
          <form onSubmit={saveAssignment} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-5">
            <select value={assignmentForm.sectionId} onChange={event => setAssignmentForm({ ...assignmentForm, sectionId: event.target.value, subjectId: '' })} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" required><option value="">Select section</option>{sections.map(section => <option key={section.id} value={section.id}>{section.gradeLevel} · {section.name}</option>)}</select>
            <select value={assignmentForm.subjectId} onChange={event => setAssignmentForm({ ...assignmentForm, subjectId: event.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" required><option value="">Select subject</option>{assignmentSubjects.map(subject => <option key={subject.id} value={subject.id}>{subject.code} · {subject.name}</option>)}</select>
            <select value={assignmentForm.teacherId} onChange={event => setAssignmentForm({ ...assignmentForm, teacherId: event.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" required><option value="">Select teacher</option>{teachers.map(teacher => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}</select>
            <input type="number" min="0" max="60" step="0.5" value={assignmentForm.weeklyHours} onChange={event => setAssignmentForm({ ...assignmentForm, weeklyHours: event.target.value })} aria-label="Weekly hours" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" required />
            <button className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white">Assign teacher</button>
          </form>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Section</th><th className="p-3">Subject</th><th className="p-3">Teacher</th><th className="p-3">Weekly Hours</th><th className="p-3"></th></tr></thead>
              <tbody className="divide-y divide-slate-100">{data.assignments.map(item => <tr key={item.id}><td className="p-3">{item.gradeLevel} · {item.sectionName}</td><td className="p-3">{item.subjectCode} · {item.subjectName}</td><td className="p-3">{item.teacherName}</td><td className="p-3">{item.weeklyHours}</td><td className="p-3 text-right"><button onClick={() => removeAssignment(item.id)} className="text-rose-700">Remove</button></td></tr>)}{data.assignments.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-500">No teacher assignments for this school year yet.</td></tr>}</tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'rooms' && (
        <div className="space-y-4">
          <form onSubmit={saveRoom} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
            <input value={roomForm.name} onChange={event => setRoomForm({ ...roomForm, name: event.target.value })} placeholder="Room name" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" required />
            <input value={roomForm.building} onChange={event => setRoomForm({ ...roomForm, building: event.target.value })} placeholder="Building (optional)" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <input type="number" min="1" value={roomForm.capacity} onChange={event => setRoomForm({ ...roomForm, capacity: event.target.value })} placeholder="Capacity (optional)" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <button className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white">Add room</button>
          </form>
          <div className="grid gap-3 md:grid-cols-3">{data.rooms.map(room => <div key={room.id} className="rounded-xl border border-slate-200 bg-white p-4"><p className="font-semibold">{room.name}</p><p className="text-xs text-slate-500">{room.building || 'Building not set'} · {room.capacity || 'Capacity not set'}</p></div>)}</div>
          <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">Section room assignments remain managed in Sections. Schedule save will check the assigned section room for overlapping use.</p>
        </div>
      )}
    </div>
  );
};

export default AcademicManagementPage;
