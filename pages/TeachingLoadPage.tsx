import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db';
import { Teacher, AppointmentStatus, TeachingAssignment } from '../types';
import { KpiStrip } from '../components/EnterpriseUI';

interface TeachingLoadPageProps {
  schoolYear: string;
}

const TeachingLoadPage: React.FC<TeachingLoadPageProps> = ({ schoolYear }) => {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [academicAssignments, setAcademicAssignments] = useState<TeachingAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTeachers, setSelectedTeachers] = useState<Set<string>>(new Set());
  const [showDuplicates, setShowDuplicates] = useState(false);

  useEffect(() => {
    fetchTeachers();
  }, [schoolYear]);

  const fetchTeachers = async () => {
    try {
      const [data, academic] = await Promise.all([
        db.getTeachers(),
        db.getAcademicData(schoolYear),
      ]);
      setTeachers(data);
      setAcademicAssignments(academic.assignments || []);
    } catch (error) {
      console.error('Failed to fetch teachers:', error);
    } finally {
      setLoading(false);
    }
  };

  const updateTeacherField = async (teacherId: string, field: keyof Teacher, value: any) => {
    const teacherToUpdate = teachers.find(t => t.id === teacherId);
    if (!teacherToUpdate) return;

    const updated = { ...teacherToUpdate, [field]: value };

    if (['firstName', 'middleName', 'lastName'].includes(field)) {
      const first = field === 'firstName' ? value : updated.firstName || '';
      const middle = field === 'middleName' ? value : updated.middleName || '';
      const last = field === 'lastName' ? value : updated.lastName || '';
      updated.name = `${first} ${middle} ${last}`.trim().replace(/\s+/g, ' ');
    }

    setTeachers(prev => prev.map(t => (t.id === teacherId ? updated : t)));

    try {
      await db.saveTeachers([updated]);
    } catch (e) {
      console.error('Failed to update teacher', e);
    }
  };

  const handleAddTeacher = async () => {
    const newTeacher: Teacher = {
      id: `new-${Date.now()}`,
      employeeId: `EMP-${Date.now()}`,
      name: '',
      firstName: '',
      middleName: '',
      lastName: '',
      gender: 'Female',
      position: 'Teacher I',
      status: AppointmentStatus.REGULAR,
      isAdviserEligible: false,
      specialization: [],
      degree: '',
      yearsInService: 0,
      availability: [],
    };

    try {
      const saved = await db.saveTeachers([newTeacher]);
      if (saved && saved.length > 0) {
        setTeachers(prev => [saved[0], ...prev]);
      } else {
        fetchTeachers();
      }
    } catch (e) {
      console.error('Failed to add new teacher', e);
    }
  };

  const nameCounts = useMemo(() => {
    const counts = new Map<string, number>();
    teachers.forEach(t => {
      const n = t.name.trim().toLowerCase();
      counts.set(n, (counts.get(n) || 0) + 1);
    });
    return counts;
  }, [teachers]);

  const filteredTeachers = useMemo(() => {
    return teachers.filter(t => {
      if (showDuplicates) {
        const n = t.name.trim().toLowerCase();
        if ((nameCounts.get(n) || 0) <= 1) return false;
      }
      return (
        searchQuery === '' ||
        t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (t.position && t.position.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (t.learningAreas && t.learningAreas.toLowerCase().includes(searchQuery.toLowerCase()))
      );
    });
  }, [teachers, showDuplicates, nameCounts, searchQuery]);

  const kpi = useMemo(() => {
    const advisers = teachers.filter(t => t.isAdviserEligible).length;
    const duplicateEntries = teachers.filter(t => (nameCounts.get(t.name.trim().toLowerCase()) || 0) > 1).length;
    return {
      total: teachers.length,
      advisers,
      nonAdvisers: teachers.length - advisers,
      duplicateEntries,
    };
  }, [teachers, nameCounts]);

  const workload = useMemo(() => {
    const byTeacher = new Map<string, { classes: number; hours: number }>();
    academicAssignments.forEach(assignment => {
      const current = byTeacher.get(assignment.teacherId) || { classes: 0, hours: 0 };
      current.classes += 1;
      current.hours += Number(assignment.weeklyHours || 0);
      byTeacher.set(assignment.teacherId, current);
    });
    return {
      byTeacher,
      classCount: academicAssignments.length,
      weeklyHours: academicAssignments.reduce((total, item) => total + Number(item.weeklyHours || 0), 0),
    };
  }, [academicAssignments]);

  const toggleSelectAll = () => {
    if (selectedTeachers.size === filteredTeachers.length && filteredTeachers.length > 0) {
      setSelectedTeachers(new Set());
    } else {
      setSelectedTeachers(new Set(filteredTeachers.map(t => t.id)));
    }
  };

  const toggleSelect = (id: string) => {
    const newSelected = new Set(selectedTeachers);
    if (newSelected.has(id)) newSelected.delete(id);
    else newSelected.add(id);
    setSelectedTeachers(newSelected);
  };

  const handleBulkDelete = async () => {
    if (selectedTeachers.size === 0) return;
    if (!window.confirm(`Delete ${selectedTeachers.size} selected teacher(s)? This cannot be undone.`)) return;

    setTeachers(prev => prev.filter(t => !selectedTeachers.has(t.id)));
    try {
      await Promise.all([...selectedTeachers].map(id => db.deleteTeacher(id)));
      setSelectedTeachers(new Set());
    } catch (e) {
      console.error('Failed to execute bulk delete', e);
      fetchTeachers();
    }
  };

  const handleDeleteTeacher = async (teacherId: string) => {
    if (!window.confirm('Delete this teacher record? This cannot be undone.')) return;
    setTeachers(prev => prev.filter(t => t.id !== teacherId));
    try {
      await db.deleteTeacher(teacherId);
    } catch (e) {
      console.error('Failed to delete teacher', e);
      fetchTeachers();
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'NO', 'FULL NAME', 'FIRST NAME', 'MIDDLE NAME', 'LAST NAME', 'GENDER', 'FUND SOURCE',
      'POSITION', 'NATURE OF APPOINTMENT', 'DEGREE/BACCALAUREATE', 'MAJOR', 'MINOR',
      'POST-GRADUATE', 'LEARNING AREAS TAUGHT', 'OTHERS', 'ADVISER STATUS',
      'DATE OF PERMANENT APPOINTMENT', 'DATE OF BIRTH',
    ];
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredTeachers.map((t, i) => [
      i + 1, t.name, t.firstName || '', t.middleName || '', t.lastName || '', t.gender,
      t.fundSource || '', t.position || '', t.natureOfAppointment || '', t.baccalaureate || '',
      t.major || '', t.minor || '', t.postGraduate || '', t.learningAreas || '', t.others || '',
      t.isAdviserEligible ? 'ADVISER' : 'NON-ADVISER', t.dateOfAppointment || '', t.dateOfBirth || '',
    ].map(esc).join(','));
    const csv = [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Teaching_Load_Finalization.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="enterprise-panel p-12 text-center text-xs text-slate-400">
        Loading Teaching Load Matrix…
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <KpiStrip
        items={[
          { label: 'Total Faculty', value: kpi.total, sub: 'In matrix', tone: 'blue' },
          { label: 'Advisers', value: kpi.advisers, sub: 'Eligible', tone: 'emerald' },
          { label: 'Non-Advisers', value: kpi.nonAdvisers, sub: 'Subject loads', tone: 'neutral' },
          {
            label: 'Duplicate Names',
            value: kpi.duplicateEntries,
            sub: showDuplicates ? 'Filtered to duplicates' : 'Click Duplicates to inspect',
            tone: kpi.duplicateEntries > 0 ? 'amber' : 'emerald',
            onClick: () => setShowDuplicates(v => !v),
          },
          { label: 'Assigned Classes', value: workload.classCount, sub: `SY ${schoolYear}`, tone: 'indigo' },
          { label: 'Weekly Load', value: `${workload.weeklyHours.toFixed(1)}h`, sub: 'From academic assignments', tone: 'blue' },
        ]}
      />

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-800">Teacher Workload Summary</h3>
          <p className="text-xs text-slate-500">Teaching assignments and configured weekly hours · SY {schoolYear}</p>
        </div>
        <div className="max-h-64 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr><th className="p-3">Teacher</th><th className="p-3">Assigned classes</th><th className="p-3">Weekly hours</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teachers.filter(teacher => workload.byTeacher.has(teacher.id)).map(teacher => {
                const load = workload.byTeacher.get(teacher.id)!;
                return <tr key={teacher.id}><td className="p-3 font-medium text-slate-800">{teacher.name}</td><td className="p-3">{load.classes}</td><td className="p-3">{load.hours.toFixed(1)}h</td></tr>;
              })}
              {workload.classCount === 0 && <tr><td colSpan={3} className="p-5 text-center text-slate-500">No assignments configured. Use Academic Management to assign subjects and weekly hours.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="page-toolbar">
        <div className="filter-group">
          <div className="relative w-full sm:w-72">
            <svg className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Search name, position, or learning area..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="enterprise-input pl-8"
            />
          </div>
          <span className="text-[11px] font-medium text-slate-500 tabular-nums">
            {filteredTeachers.length} of {teachers.length} rows
          </span>
        </div>

        <div className="action-group">
          <button
            onClick={() => setShowDuplicates(!showDuplicates)}
            className={showDuplicates ? 'btn bg-amber-600 text-white hover:bg-amber-700' : 'btn-ghost'}
          >
            {showDuplicates ? 'Show All Records' : 'Find Duplicates'}
          </button>

          {selectedTeachers.size > 0 && (
            <button onClick={handleBulkDelete} className="btn-danger">
              Delete ({selectedTeachers.size})
            </button>
          )}

          <button onClick={handleExportCsv} className="btn-ghost">Export CSV</button>
          <button onClick={handleAddTeacher} className="btn-primary">+ Add Row</button>
          <button onClick={() => window.print()} className="btn-dark">Print Matrix</button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg shadow-xs print:shadow-none print:border-none overflow-hidden w-full">
        <div className="hidden print:block text-center mb-4">
          <h2 className="text-base font-black uppercase tracking-widest text-gray-900">
            Data for Teaching Load Finalization
          </h2>
        </div>

        <div className="overflow-auto print:overflow-visible" style={{ maxHeight: 'min(70vh, 760px)' }}>
          <table className="w-full border-collapse text-[11px] text-center uppercase min-w-[2000px] print:border print:border-black">
            <thead className="sticky top-0 z-20 bg-slate-100 print:bg-gray-100">
              <tr className="font-semibold text-slate-700 print:text-black">
                <th className="border border-slate-300 print:border-black p-2 w-10 sticky left-0 bg-slate-100 z-30 no-print">
                  <input
                    type="checkbox"
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    checked={selectedTeachers.size > 0 && selectedTeachers.size === filteredTeachers.length}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="border border-slate-300 print:border-black p-2 w-10 sticky left-10 bg-slate-100 z-30 print:static">NO.</th>
                <th className="border border-slate-300 print:border-black p-2 w-48 sticky left-20 bg-slate-100 z-30 print:static">FULL NAME</th>
                <th className="border border-slate-300 print:border-black p-2 w-32">FIRST NAME</th>
                <th className="border border-slate-300 print:border-black p-2 w-32">MIDDLE NAME</th>
                <th className="border border-slate-300 print:border-black p-2 w-32">LAST NAME</th>
                <th className="border border-slate-300 print:border-black p-2 w-24">GENDER</th>
                <th className="border border-slate-300 print:border-black p-2 w-28">FUND SOURCE</th>
                <th className="border border-slate-300 print:border-black p-2 w-32">POSITION</th>
                <th className="border border-slate-300 print:border-black p-2 w-36">NATURE OF APPOINTMENT</th>
                <th className="border border-slate-300 print:border-black p-2 w-44">DEGREE / BACCALAUREATE</th>
                <th className="border border-slate-300 print:border-black p-2 w-44">MAJOR / SPECIALIZATION</th>
                <th className="border border-slate-300 print:border-black p-2 w-32">MINOR</th>
                <th className="border border-slate-300 print:border-black p-2 w-44">POST-GRADUATE DEGREE</th>
                <th className="border border-slate-300 print:border-black p-2 w-48">LEARNING AREAS TAUGHT</th>
                <th className="border border-slate-300 print:border-black p-2 w-32">OTHERS</th>
                <th className="border border-slate-300 print:border-black p-2 w-32">ADVISER STATUS</th>
                <th className="border border-slate-300 print:border-black p-2 w-36">DATE PERMANENT APPT</th>
                <th className="border border-slate-300 print:border-black p-2 w-32">DATE OF BIRTH</th>
                <th className="border border-slate-300 print:border-black p-2 w-14 no-print">DEL</th>
              </tr>
            </thead>
            <tbody className="bg-white text-slate-800">
              {filteredTeachers.map((teacher, idx) => (
                <tr key={teacher.id} className="hover:bg-blue-50/40 print:break-inside-avoid transition-colors group">
                  <td className="border border-slate-200 print:border-black p-1 bg-slate-50 group-hover:bg-blue-50/40 sticky left-0 z-10 no-print">
                    <input
                      type="checkbox"
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      checked={selectedTeachers.has(teacher.id)}
                      onChange={() => toggleSelect(teacher.id)}
                    />
                  </td>
                  <td className="border border-slate-200 print:border-black p-1 font-semibold bg-slate-50 group-hover:bg-blue-50/40 sticky left-10 z-10 print:static tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-200 print:border-black p-1.5 font-semibold text-left bg-slate-50 group-hover:bg-blue-50/40 sticky left-20 z-10 print:static shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)] print:shadow-none">
                    {teacher.name || '—'}
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.firstName || ''} onChange={e => updateTeacherField(teacher.id, 'firstName', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.middleName || ''} onChange={e => updateTeacherField(teacher.id, 'middleName', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.lastName || ''} onChange={e => updateTeacherField(teacher.id, 'lastName', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <select className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase appearance-none focus:bg-white" value={teacher.gender} onChange={e => updateTeacherField(teacher.id, 'gender', e.target.value)}>
                      <option value="Male">MALE</option>
                      <option value="Female">FEMALE</option>
                    </select>
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.fundSource || ''} onChange={e => updateTeacherField(teacher.id, 'fundSource', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.position || ''} onChange={e => updateTeacherField(teacher.id, 'position', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.natureOfAppointment || ''} onChange={e => updateTeacherField(teacher.id, 'natureOfAppointment', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.baccalaureate || ''} onChange={e => updateTeacherField(teacher.id, 'baccalaureate', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.major || ''} onChange={e => updateTeacherField(teacher.id, 'major', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.minor || ''} onChange={e => updateTeacherField(teacher.id, 'minor', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.postGraduate || ''} onChange={e => updateTeacherField(teacher.id, 'postGraduate', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.learningAreas || ''} onChange={e => updateTeacherField(teacher.id, 'learningAreas', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.others || ''} onChange={e => updateTeacherField(teacher.id, 'others', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <select className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase appearance-none focus:bg-white" value={teacher.isAdviserEligible ? 'true' : 'false'} onChange={e => updateTeacherField(teacher.id, 'isAdviserEligible', e.target.value === 'true')}>
                      <option value="true">ADVISER</option>
                      <option value="false">NON-ADVISER</option>
                    </select>
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.dateOfAppointment || ''} onChange={e => updateTeacherField(teacher.id, 'dateOfAppointment', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 print:border-black p-0.5">
                    <input type="text" className="w-full px-1.5 py-1 text-center outline-none bg-transparent uppercase focus:bg-white focus:ring-1 focus:ring-blue-500 rounded-sm" value={teacher.dateOfBirth || ''} onChange={e => updateTeacherField(teacher.id, 'dateOfBirth', e.target.value)} />
                  </td>
                  <td className="border border-slate-200 p-1 no-print">
                    <button
                      onClick={() => handleDeleteTeacher(teacher.id)}
                      className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 px-2 py-1 rounded text-[11px] font-semibold"
                      title="Delete Teacher"
                    >
                      Del
                    </button>
                  </td>
                </tr>
              ))}
              {filteredTeachers.length === 0 && (
                <tr>
                  <td colSpan={20} className="p-10 text-slate-400 font-semibold">
                    No matching teacher records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { size: legal landscape; margin: 0.25in; }
          html, body { height: auto !important; overflow: visible !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          #root, #root > div, main { height: auto !important; overflow: visible !important; display: block !important; position: static !important; }
          .no-print { display: none !important; }
          table { border-collapse: collapse !important; }
          td, th { border-color: black !important; color: black !important; }
          input, select { border: none !important; appearance: none !important; -webkit-appearance: none !important; -moz-appearance: none !important; }
        }
      `,
      }} />
    </div>
  );
};

export default TeachingLoadPage;
