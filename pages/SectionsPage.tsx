import React, { useState, useMemo, useEffect } from 'react';
import { db } from '../db';
import { Section, Teacher, GradeLevel, Shift, Student, SchoolRoom, computeAgeAsOfFirstFridayJune } from '../types';
import DataTable, { DataTableColumn } from '../components/DataTable';
import { EnterpriseModal, KpiStrip, StatusBadge } from '../components/EnterpriseUI';

interface SectionsPageProps {
  schoolYear: string;
}

const SectionsPage: React.FC<SectionsPageProps> = ({ schoolYear }) => {
  const [sections, setSections] = useState<Section[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [rooms, setRooms] = useState<SchoolRoom[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);

  const [draftSearch, setDraftSearch] = useState('');
  const [dragOverSectionId, setDragOverSectionId] = useState<string | null>(null);
  const [draftViewMode, setDraftViewMode] = useState<'all' | 'grouped'>('all');
  const [expandedDraftGroups, setExpandedDraftGroups] = useState<string[]>([]);
  const [previewStudent, setPreviewStudent] = useState<Student | null>(null);
  const [previewGroup, setPreviewGroup] = useState<{ name: string; students: Student[] } | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [selectedProfileSection, setSelectedProfileSection] = useState<Section | null>(null);
  const [formData, setFormData] = useState<Partial<Section>>({
    name: '',
    gradeLevel: GradeLevel.G1,
    adviserId: '',
    room: '',
    shift: Shift.AM,
    capacity: 30,
  });
  const [useManualGrade, setUseManualGrade] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterShift, setFilterShift] = useState<string>('ALL');

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const [sectionsData, teachersData, studentsData, academicData] = await Promise.all([
          db.getSections(schoolYear),
          db.getTeachers(),
          db.getStudents(schoolYear),
          db.getAcademicData(schoolYear),
        ]);
        setSections(sectionsData);
        setTeachers(teachersData);
        setAllStudents(studentsData);
        setRooms(academicData.rooms || []);
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [schoolYear]);

  const enrolledStudents = useMemo(
    () => allStudents.filter(s => s.enrollmentStatus !== 'DRAFT' && s.sectionId),
    [allStudents]
  );

  const draftStudents = useMemo(
    () =>
      allStudents
        .filter(s => s.enrollmentStatus === 'DRAFT' && !s.sectionId)
        .filter(s => {
          const search = draftSearch.toLowerCase();
          return (
            s.lastName.toLowerCase().includes(search) ||
            s.firstName.toLowerCase().includes(search) ||
            s.lrn.includes(search)
          );
        })
        .sort((a, b) => a.lastName.localeCompare(b.lastName)),
    [allStudents, draftSearch]
  );

  const groupedDraftStudents = useMemo(() => {
    const groups: Record<string, Student[]> = {};
    const normalizeSectionLabel = (value: string) => {
      const v = String(value || '').trim();
      if (!v || v.toUpperCase() === 'N/A') return '';
      return v;
    };

    const deriveDraftOriginKey = (s: Student) => {
      const batch = normalizeSectionLabel((s.importBatch || '').toString());
      const prev = normalizeSectionLabel(s.previousSection || '');
      if (batch) return `SF5_IMPORT :: ${batch}`;
      if (prev) return `SF5_PREV :: ${s.gradeLevel} :: ${prev}`;
      return `SF5_PREV :: ${s.gradeLevel} :: (Unspecified Section)`;
    };

    draftStudents.forEach(s => {
      const key = deriveDraftOriginKey(s);
      if (!groups[key]) groups[key] = [];
      groups[key].push(s);
    });

    return groups;
  }, [draftStudents]);

  const eligibleAdvisers = useMemo(() => teachers.filter(t => t.isAdviserEligible), [teachers]);

  const filteredSections = useMemo(() => {
    return sections.filter(section => {
      if (filterShift !== 'ALL' && section.shift !== filterShift) return false;
      return true;
    });
  }, [sections, filterShift]);

  const kpi = useMemo(() => {
    const assigned = sections.filter(s => !!s.adviserId).length;
    const totalCapacity = sections.reduce((sum, s) => sum + (s.capacity || 0), 0);
    return {
      totalSections: sections.length,
      assigned,
      enrolled: enrolledStudents.length,
      totalCapacity,
      drafts: allStudents.filter(s => s.enrollmentStatus === 'DRAFT' && !s.sectionId).length,
    };
  }, [sections, enrolledStudents, allStudents]);

  const handleDragStart = (e: React.DragEvent, studentId: string) => {
    e.dataTransfer.setData('studentId', studentId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleGroupDragStart = (e: React.DragEvent, groupName: string) => {
    e.dataTransfer.setData('groupName', groupName);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropOnSection = async (e: React.DragEvent, sectionId: string) => {
    e.preventDefault();
    setDragOverSectionId(null);

    const studentId = e.dataTransfer.getData('studentId');
    const groupName = e.dataTransfer.getData('groupName');

    if (groupName) {
      const studentsInGroup = groupedDraftStudents[groupName];
      if (!studentsInGroup || studentsInGroup.length === 0) return;

      try {
        const updatedStudents = studentsInGroup.map(student => ({
          ...student,
          sectionId,
          enrollmentStatus: 'ENROLLED' as const,
        }));
        await db.saveStudents(updatedStudents);
        setAllStudents(prev => {
          const newAll = [...prev];
          updatedStudents.forEach(upd => {
            const idx = newAll.findIndex(s => s.id === upd.id);
            if (idx !== -1) newAll[idx] = upd;
          });
          return newAll;
        });
      } catch (err) {
        console.error('Bulk enrollment failed', err);
        alert('Failed to enroll group of students.');
      }
      return;
    }

    if (!studentId) return;
    const student = allStudents.find(s => s.id === studentId);
    if (!student) return;

    try {
      const updatedStudent: Student = {
        ...student,
        sectionId,
        enrollmentStatus: 'ENROLLED',
      };
      await db.saveStudents([updatedStudent]);
      setAllStudents(prev => prev.map(s => (s.id === studentId ? updatedStudent : s)));
    } catch (err) {
      console.error('Enrollment failed', err);
      alert('Failed to enroll student.');
    }
  };

  const handleSave = () => {
    if (!formData.name) return alert('Section Name is required');

    const newSection: Section = {
      id: (formData.id || Date.now().toString()) as string,
      name: formData.name as string,
      gradeLevel: formData.gradeLevel as GradeLevel,
      schoolYear: formData.schoolYear || schoolYear,
      adviserId: formData.adviserId || null,
      room: formData.room || 'TBD',
      shift: formData.shift as Shift,
      capacity: formData.capacity || 30,
      status: formData.adviserId ? 'OK' : 'PENDING',
    };

    const updated = formData.id
      ? sections.map(s => (s.id === formData.id ? newSection : s))
      : [...sections, newSection];

    setSections(updated);
    db.saveSections(updated);
    setIsModalOpen(false);
  };

  const handleAutoSectioning = async (studentsToProcess: Student[]) => {
    if (studentsToProcess.length === 0) return;

    const [latestSections, latestStudents] = await Promise.all([
      db.getSections(schoolYear),
      db.getStudents(schoolYear),
    ]);

    const currentCounts: Record<string, number> = {};
    latestSections.forEach(sec => {
      currentCounts[sec.id] = latestStudents.filter(st => st.sectionId === sec.id).length;
    });

    const sectionsByGrade = latestSections.reduce((acc, sec) => {
      if (!acc[sec.gradeLevel]) acc[sec.gradeLevel] = [];
      acc[sec.gradeLevel].push(sec);
      return acc;
    }, {} as Record<string, Section[]>);

    const getNextGL = (current: string): string => {
      const levels = Object.values(GradeLevel);
      const idx = levels.indexOf(current as GradeLevel);
      if (idx === -1 || idx === levels.length - 1) return current;
      return levels[idx + 1];
    };

    let assignedCount = 0;
    const updates: Student[] = [];

    for (const student of studentsToProcess) {
      const isPromoted =
        student.kinderAppraisal === 'GRADE ONE READY' ||
        (student.actionTaken &&
          (student.actionTaken.toUpperCase().includes('PROMOTED') ||
            student.actionTaken.toUpperCase().includes('CONDITIONAL')));

      const targetGL = isPromoted ? getNextGL(student.gradeLevel as string) : (student.gradeLevel as string);
      const availableSections =
        sectionsByGrade[targetGL]?.filter(sec => currentCounts[sec.id] < sec.capacity) || [];

      if (availableSections.length > 0) {
        const bestSection = availableSections.sort((a, b) => currentCounts[a.id] - currentCounts[b.id])[0];
        updates.push({
          ...student,
          gradeLevel: targetGL as GradeLevel,
          sectionId: bestSection.id,
          enrollmentStatus: 'ENROLLED',
        });
        currentCounts[bestSection.id]++;
        assignedCount++;
      }
    }

    if (updates.length > 0) {
      await db.saveStudents(updates);
      setAllStudents(prev => {
        const newAll = [...prev];
        updates.forEach(upd => {
          const idx = newAll.findIndex(s => s.id === upd.id);
          if (idx !== -1) newAll[idx] = upd;
        });
        return newAll;
      });
      alert(
        `Auto-sectioned ${assignedCount} students. ${studentsToProcess.length - assignedCount} remained unassigned due to capacity limits.`
      );
    } else {
      alert('No students could be assigned. Check section capacities and grade levels.');
    }
  };

  const unenrollAllStudents = async (sectionId: string) => {
    const studentsInSection = allStudents.filter(s => s.sectionId === sectionId);
    if (studentsInSection.length === 0) return alert('No students found in this section.');
    if (!confirm(`Unenroll all ${studentsInSection.length} students from this section and return them to SF5 Draft Library?`)) return;

    try {
      const updatedStudents = studentsInSection.map(student => ({
        ...student,
        sectionId: null,
        enrollmentStatus: 'DRAFT' as const,
      }));
      await db.saveStudents(updatedStudents);
      setAllStudents(prev => {
        const newAll = [...prev];
        updatedStudents.forEach(upd => {
          const idx = newAll.findIndex(s => s.id === upd.id);
          if (idx !== -1) newAll[idx] = upd;
        });
        return newAll;
      });
      alert('Successfully unenrolled all students and moved them to Draft Library.');
    } catch (error) {
      console.error('Failed to unenroll students:', error);
      alert('Failed to unenroll students.');
    }
  };

  const deleteSection = async (id: string) => {
    if (!confirm('Are you sure? This will unenroll students in this section.')) return;
    try {
      await db.deleteSection(id);
      const studentsInSection = allStudents.filter(s => s.sectionId === id);
      if (studentsInSection.length > 0) {
        const updatedStudents = studentsInSection.map(student => ({
          ...student,
          sectionId: null,
          enrollmentStatus: 'DRAFT' as const,
        }));
        await db.saveStudents(updatedStudents);
        setAllStudents(prev =>
          prev.map(s => (s.sectionId === id ? { ...s, sectionId: null, enrollmentStatus: 'DRAFT' } : s))
        );
      }
      setSections(prev => prev.filter(s => s.id !== id));
    } catch (error) {
      console.error('Failed to delete section:', error);
      alert('Failed to delete section.');
    }
  };

  const handleDeleteStudent = async (studentId: string, name: string) => {
    if (!confirm(`Permanently delete the record for ${name}?`)) return;
    try {
      await db.deleteStudent(studentId);
      setAllStudents(prev => prev.filter(s => s.id !== studentId));
    } catch (err) {
      console.error('Delete failed', err);
      alert('Failed to delete student record.');
    }
  };

  const handleBulkDeleteDrafts = async (studentsToDelete: Student[], groupName?: string) => {
    const count = studentsToDelete.length;
    if (count === 0) return;
    if (!confirm(`Permanently delete all ${count} records ${groupName ? `from "${groupName}"` : 'in Drafts Library'}?`)) return;

    try {
      await Promise.all(studentsToDelete.map(s => db.deleteStudent(s.id)));
      const idsToDelete = studentsToDelete.map(s => s.id);
      setAllStudents(prev => prev.filter(s => !idsToDelete.includes(s.id)));
      alert(`Successfully deleted ${count} records.`);
    } catch (err) {
      console.error('Bulk delete failed', err);
      alert('Failed to delete records.');
    }
  };

  const handleDeleteDuplicates = async () => {
    if (!confirm('Delete all duplicate sections (keeping oldest of each)? Students in deleted sections will be unassigned.')) return;
    try {
      const result = await db.deleteDuplicateSections();
      alert(result.message);
      const sectionsData = await db.getSections(schoolYear);
      setSections(sectionsData);
    } catch (error) {
      console.error('Failed to delete duplicates:', error);
      alert('Failed to delete duplicate sections.');
    }
  };

  const getSectionStudents = (sectionId: string) =>
    enrolledStudents.filter(s => s.sectionId === sectionId).sort((a, b) => a.lastName.localeCompare(b.lastName));

  const sectionColumns: DataTableColumn<Section>[] = [
    {
      id: 'gradeLevel',
      header: 'Grade',
      sortValue: s => s.gradeLevel,
      cell: s => <span className="font-medium text-slate-700 whitespace-nowrap">{s.gradeLevel}</span>,
    },
    {
      id: 'name',
      header: 'Section',
      sortValue: s => s.name,
      cell: s => <span className="font-semibold text-slate-900">{s.name}</span>,
    },
    {
      id: 'room',
      header: 'Room',
      sortValue: s => s.room || '',
      cell: s => <span className="text-slate-600">{s.room || '—'}</span>,
    },
    {
      id: 'shift',
      header: 'Shift',
      align: 'center',
      sortValue: s => s.shift,
      cell: s => <StatusBadge tone={s.shift === 'AM' ? 'blue' : 'indigo'}>{s.shift}</StatusBadge>,
    },
    {
      id: 'adviser',
      header: 'Adviser',
      sortValue: s => teachers.find(t => t.id === s.adviserId)?.name || 'ZZZ',
      cell: s => {
        const adviser = teachers.find(t => t.id === s.adviserId);
        return adviser ? (
          <span className="font-medium text-slate-800">{adviser.name}</span>
        ) : (
          <span className="text-amber-700 font-medium">Unassigned</span>
        );
      },
    },
    {
      id: 'enrollment',
      header: 'Enrollment',
      align: 'right',
      sortValue: s => enrolledStudents.filter(st => st.sectionId === s.id).length,
      cell: s => {
        const count = enrolledStudents.filter(st => st.sectionId === s.id).length;
        const pct = s.capacity > 0 ? Math.min(Math.round((count / s.capacity) * 100), 100) : 0;
        return (
          <div className="flex items-center justify-end gap-2">
            <div className="w-14 h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${pct >= 95 ? 'bg-rose-500' : 'bg-blue-600'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="tabular-nums font-semibold text-slate-800 whitespace-nowrap">
              {count} / {s.capacity}
            </span>
          </div>
        );
      },
    },
    {
      id: 'status',
      header: 'Status',
      align: 'center',
      sortValue: s => s.status,
      cell: s => <StatusBadge tone={s.status === 'OK' ? 'green' : 'amber'} dot>{s.status}</StatusBadge>,
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      hideable: false,
      sortable: false,
      headerClassName: 'no-print',
      cellClassName: 'no-print',
      cell: s => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          <button
            onClick={() => { setSelectedProfileSection(s); setIsProfileOpen(true); }}
            className="px-2 py-1 rounded text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
          >
            View
          </button>
          <button
            onClick={() => { setFormData(s); setIsModalOpen(true); }}
            className="px-2 py-1 rounded text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
          >
            Edit
          </button>
          <button
            onClick={() => unenrollAllStudents(s.id)}
            className="px-2 py-1 rounded text-[11px] font-semibold text-amber-700 hover:bg-amber-50"
            title="Move all enrolled students to drafts"
          >
            Unenroll
          </button>
          <button
            onClick={() => deleteSection(s.id)}
            className="px-2 py-1 rounded text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  // Formal Section Profile Print View
  if (isProfileOpen && selectedProfileSection) {
    const adviser = teachers.find(t => t.id === selectedProfileSection.adviserId);
    const secStudents = getSectionStudents(selectedProfileSection.id);

    return (
      <div className="space-y-4">
        <div className="page-toolbar no-print">
          <button onClick={() => setIsProfileOpen(false)} className="btn-ghost">
            ← Back to Sections
          </button>
          <button onClick={() => window.print()} className="btn-dark">
            Print Formal Record
          </button>
        </div>

        <div className="bg-white p-8 md:p-12 border border-slate-200 rounded-lg shadow-sm print:shadow-none print:border-none print:p-0 flex flex-col min-h-[11.69in] max-w-4xl mx-auto w-full">
          <div className="text-center mb-8 border-b-2 border-black pb-6">
            <p className="text-[10px] uppercase font-bold text-gray-500 tracking-[0.2em] mb-1">Republic of the Philippines</p>
            <p className="text-[18px] font-black uppercase tracking-widest text-gray-900 leading-none">Department of Education</p>
            <div className="flex justify-center space-x-8 mt-2 text-[10px] font-bold text-gray-500 uppercase tracking-widest">
              <span>Region IV-A CALABARZON</span>
              <span>•</span>
              <span>Division of City Schools</span>
            </div>
            <h2 className="text-2xl font-black mt-6 uppercase tracking-tight text-gray-900 leading-none">Official Section Registry</h2>
            <p className="text-xs font-bold text-blue-600 uppercase tracking-[0.3em] mt-2">
              School Year {selectedProfileSection.schoolYear}
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-0 mb-6 border-2 border-black">
            <div className="border-r-2 border-b-2 lg:border-b-0 border-black p-4 text-center bg-gray-50 print:bg-white">
              <p className="text-[8px] text-gray-500 font-bold uppercase tracking-widest mb-1">Grade Level</p>
              <p className="font-black text-gray-900 text-base uppercase leading-none">{selectedProfileSection.gradeLevel}</p>
            </div>
            <div className="border-r-0 lg:border-r-2 border-b-2 lg:border-b-0 border-black p-4 text-center">
              <p className="text-[8px] text-gray-500 font-bold uppercase tracking-widest mb-1">Section Name</p>
              <p className="font-black text-gray-900 text-base uppercase leading-none">{selectedProfileSection.name}</p>
            </div>
            <div className="border-r-2 border-black p-4 text-center bg-gray-50 print:bg-white">
              <p className="text-[8px] text-gray-500 font-bold uppercase tracking-widest mb-1">Shift</p>
              <p className="font-black text-gray-900 text-base uppercase leading-none">{selectedProfileSection.shift} Shift</p>
            </div>
            <div className="p-4 text-center">
              <p className="text-[8px] text-gray-500 font-bold uppercase tracking-widest mb-1">Room</p>
              <p className="font-black text-gray-900 text-base uppercase leading-none">{selectedProfileSection.room}</p>
            </div>
          </div>

          <div className="mb-6 p-5 bg-gray-900 text-white flex flex-col md:flex-row items-center justify-between gap-4 print:bg-white print:text-black print:border-2 print:border-black">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.3em] opacity-60 print:opacity-100">Designated Section Adviser</p>
              <h3 className="text-2xl font-black tracking-tight mt-1 uppercase">{adviser?.name || 'PENDING ASSIGNMENT'}</h3>
              <div className="flex flex-wrap gap-2 mt-2">
                <span className="text-[9px] font-bold uppercase bg-white/10 px-3 py-1 rounded print:bg-gray-100">{adviser?.position || 'Teacher Rank'}</span>
                <span className="text-[9px] font-bold uppercase bg-white/10 px-3 py-1 rounded print:bg-gray-100">{adviser?.status || 'Active Status'}</span>
              </div>
            </div>
            <div className="text-center">
              <span className="block text-2xl font-black leading-none">{secStudents.length}</span>
              <span className="text-[9px] font-bold uppercase tracking-widest opacity-60 print:opacity-100">Enrolled</span>
            </div>
          </div>

          <div className="flex-1 border-2 border-black">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-100 text-[10px] font-black text-gray-900 uppercase tracking-widest border-b-2 border-black">
                  <th className="px-4 py-3 w-12 text-center border-r-2 border-black">NO.</th>
                  <th className="px-4 py-3 w-40 border-r-2 border-black">LRN Number</th>
                  <th className="px-4 py-3 border-r-2 border-black">Student Full Name (Surname, Given Name)</th>
                  <th className="px-4 py-3 w-16 text-center">Sex</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black">
                {secStudents.map((student, idx) => (
                  <tr key={student.id} className="print:break-inside-avoid">
                    <td className="px-4 py-2 text-center font-bold text-gray-500 print:text-black border-r-2 border-black">{idx + 1}</td>
                    <td className="px-4 py-2 font-mono text-xs text-gray-800 print:text-black border-r-2 border-black">{student.lrn}</td>
                    <td className="px-4 py-2 font-bold text-gray-900 uppercase text-xs border-r-2 border-black">
                      {student.lastName}, {student.firstName}
                    </td>
                    <td className="px-4 py-2 text-center font-bold text-xs text-gray-700 print:text-black">{student.gender.charAt(0)}</td>
                  </tr>
                ))}
                {secStudents.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-16 text-center text-gray-400 font-bold">
                      No official student records found for this registry.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-6 grid grid-cols-2 border-2 border-black">
            <div className="p-4 border-r-2 border-black bg-gray-50 print:bg-white flex justify-center gap-10">
              <div className="text-center">
                <span className="block text-lg font-black">{secStudents.filter(s => s.gender === 'Male').length}</span>
                <span className="text-[9px] font-bold uppercase text-gray-500">Total Males</span>
              </div>
              <div className="text-center">
                <span className="block text-lg font-black">{secStudents.filter(s => s.gender === 'Female').length}</span>
                <span className="text-[9px] font-bold uppercase text-gray-500">Total Females</span>
              </div>
            </div>
            <div className="p-4 text-center flex flex-col justify-center">
              <p className="text-[9px] font-bold uppercase text-blue-600 mb-0.5">Final Enrollment Summary</p>
              <p className="text-2xl font-black text-gray-900">{secStudents.length} Students</p>
            </div>
          </div>

          <div className="mt-14 grid grid-cols-2 gap-16 px-6 mb-6">
            <div className="text-center">
              <div className="border-b-2 border-black h-10 flex items-end justify-center">
                <span className="font-black uppercase text-xs">{adviser?.name || '__________________________'}</span>
              </div>
              <p className="text-[10px] font-bold uppercase tracking-widest mt-2 text-gray-900">Certified by: Class Adviser</p>
            </div>
            <div className="text-center">
              <div className="border-b-2 border-black h-10 flex items-end justify-center">
                <span className="font-black uppercase text-xs">__________________________</span>
              </div>
              <p className="text-[10px] font-bold uppercase tracking-widest mt-2 text-gray-900">Noted by: School Head / Principal</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <KpiStrip
        items={[
          { label: 'Total Sections', value: kpi.totalSections, sub: `SY ${schoolYear}`, tone: 'blue' },
          { label: 'Advisers Assigned', value: `${kpi.assigned}/${kpi.totalSections}`, sub: 'Coverage', tone: kpi.assigned === kpi.totalSections ? 'emerald' : 'amber' },
          { label: 'Enrolled Learners', value: kpi.enrolled, sub: `of ${kpi.totalCapacity} capacity`, tone: 'indigo' },
          { label: 'SF5 Drafts Queue', value: kpi.drafts, sub: 'Drag onto table row', tone: kpi.drafts > 0 ? 'amber' : 'emerald' },
        ]}
      />

      {loading ? (
        <div className="enterprise-panel p-12 text-center text-xs text-slate-400">Loading sections &amp; drafts…</div>
      ) : (
        <div className="flex flex-col xl:flex-row gap-3 items-start">
          {/* Main Sections DataTable */}
          <div className="flex-1 min-w-0 w-full">
            <DataTable
              title="Sections & Advisories"
              subtitle="Drop draft students or SF5 origin groups directly onto any section row to enroll"
              data={filteredSections}
              columns={sectionColumns}
              getRowId={s => s.id}
              searchPlaceholder="Search sections, grades, rooms, or advisers..."
              searchQuery={searchTerm}
              onSearchChange={setSearchTerm}
              searchFilter={(sec, q) => {
                const adv = teachers.find(t => t.id === sec.adviserId);
                return (
                  sec.name.toLowerCase().includes(q) ||
                  sec.gradeLevel.toLowerCase().includes(q) ||
                  (sec.room || '').toLowerCase().includes(q) ||
                  (adv && adv.name.toLowerCase().includes(q))
                );
              }}
              toolbarLeft={
                <select value={filterShift} onChange={e => setFilterShift(e.target.value)} className="enterprise-select">
                  <option value="ALL">All Shifts</option>
                  <option value={Shift.AM}>AM Shift</option>
                  <option value={Shift.PM}>PM Shift</option>
                </select>
              }
              toolbarRight={
                <>
                  <button onClick={handleDeleteDuplicates} className="btn-danger">
                    Delete Duplicates
                  </button>
                  <button
                    onClick={() => {
                      setFormData({ gradeLevel: GradeLevel.G1, shift: Shift.AM, capacity: 30, room: '', schoolYear });
                      setIsModalOpen(true);
                    }}
                    className="btn-primary"
                  >
                    + Create Section
                  </button>
                </>
              }
              rowDragProps={sec => ({
                onDragOver: (e: React.DragEvent) => {
                  e.preventDefault();
                  setDragOverSectionId(sec.id);
                },
                onDragLeave: () => setDragOverSectionId(null),
                onDrop: (e: React.DragEvent) => handleDropOnSection(e, sec.id),
                className: dragOverSectionId === sec.id ? 'bg-blue-100 ring-2 ring-inset ring-blue-500' : '',
              })}
              onResetFilters={() => {
                setSearchTerm('');
                setFilterShift('ALL');
              }}
              csvFilename={`Sections_${schoolYear}.csv`}
              defaultSort={{ id: 'gradeLevel', dir: 'asc' }}
            />
          </div>

          {/* Docked SF5 Drafts Queue Panel */}
          <aside className="w-full xl:w-80 flex-shrink-0 enterprise-panel overflow-hidden xl:sticky xl:top-16 no-print">
            <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/70 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-blue-600" />
                  <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">SF5 Drafts Queue</h3>
                  <span className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold tabular-nums">
                    {draftStudents.length}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleBulkDeleteDrafts(draftStudents)}
                    className="px-2 py-1 rounded text-[10px] font-semibold text-rose-600 hover:bg-rose-50"
                    title="Bulk Delete All Drafts"
                  >
                    Clear
                  </button>
                  <button
                    onClick={() => handleAutoSectioning(draftStudents)}
                    className="px-2 py-1 rounded bg-blue-600 text-white text-[10px] font-semibold hover:bg-blue-700"
                    title="Auto-section All Drafts"
                  >
                    Auto-Assign
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 bg-slate-200/70 p-0.5 rounded-md">
                <button
                  onClick={() => setDraftViewMode('all')}
                  className={`py-1 text-[11px] font-semibold rounded transition-colors ${
                    draftViewMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Records
                </button>
                <button
                  onClick={() => setDraftViewMode('grouped')}
                  className={`py-1 text-[11px] font-semibold rounded transition-colors ${
                    draftViewMode === 'grouped' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  By SF5 Source
                </button>
              </div>

              <input
                type="text"
                placeholder="Filter drafts by name or LRN..."
                value={draftSearch}
                onChange={e => setDraftSearch(e.target.value)}
                className="enterprise-input"
              />
            </div>

            <div className="max-h-[58vh] overflow-y-auto divide-y divide-slate-100">
              {draftStudents.length > 0 ? (
                draftViewMode === 'grouped' ? (
                  Object.keys(groupedDraftStudents)
                    .sort()
                    .map(groupName => {
                      const isExpanded = expandedDraftGroups.includes(groupName);
                      const groupList = groupedDraftStudents[groupName];
                      return (
                        <div key={groupName} className="bg-white">
                          <div
                            draggable
                            onDragStart={e => handleGroupDragStart(e, groupName)}
                            onClick={() =>
                              setExpandedDraftGroups(prev =>
                                prev.includes(groupName) ? prev.filter(g => g !== groupName) : [...prev, groupName]
                              )
                            }
                            className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 cursor-grab active:cursor-grabbing"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] text-slate-400">{isExpanded ? '▼' : '▶'}</span>
                              <span className="text-[11px] font-semibold text-slate-800 truncate">{groupName}</span>
                            </div>
                            <div className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                              <button
                                onClick={() => setPreviewGroup({ name: groupName, students: groupList })}
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-600 hover:bg-slate-200"
                              >
                                View
                              </button>
                              <button
                                onClick={() => handleAutoSectioning(groupList)}
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50"
                              >
                                Auto
                              </button>
                              <button
                                onClick={() => handleBulkDeleteDrafts(groupList, groupName)}
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-rose-600 hover:bg-rose-50"
                              >
                                Del
                              </button>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold tabular-nums">
                                {groupList.length}
                              </span>
                            </div>
                          </div>
                          {isExpanded && (
                            <div className="bg-slate-50/70 divide-y divide-slate-100 border-t border-slate-100">
                              {groupList.map(student => (
                                <div
                                  key={student.id}
                                  draggable
                                  onDragStart={e => handleDragStart(e, student.id)}
                                  className="px-4 py-1.5 flex items-center justify-between gap-2 hover:bg-blue-50/50 cursor-grab active:cursor-grabbing group"
                                >
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-semibold text-slate-800 truncate uppercase">
                                      {student.lastName}, {student.firstName}
                                    </p>
                                    <p className="text-[10px] font-mono text-slate-400 tabular-nums">{student.lrn}</p>
                                  </div>
                                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button onClick={() => setPreviewStudent(student)} className="text-[10px] font-semibold text-blue-600 hover:underline">
                                      View
                                    </button>
                                    <button onClick={() => handleAutoSectioning([student])} className="text-[10px] font-semibold text-emerald-600 hover:underline">
                                      Auto
                                    </button>
                                    <button
                                      onClick={() => handleDeleteStudent(student.id, `${student.firstName} ${student.lastName}`)}
                                      className="text-[10px] font-semibold text-rose-600 hover:underline"
                                    >
                                      Del
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                ) : (
                  draftStudents.map(student => (
                    <div
                      key={student.id}
                      draggable
                      onDragStart={e => handleDragStart(e, student.id)}
                      className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-blue-50/40 cursor-grab active:cursor-grabbing group"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full ${student.gender === 'Male' ? 'bg-blue-600' : 'bg-rose-500'}`} />
                          <span className="text-xs font-semibold text-slate-900 truncate uppercase">
                            {student.lastName}, {student.firstName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-500">
                          <span className="font-mono tabular-nums">{student.lrn}</span>
                          <span>•</span>
                          <span>{student.gradeLevel}</span>
                          {student.previousSection && <span className="truncate text-blue-600">({student.previousSection})</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                        <button
                          onClick={() => setPreviewStudent(student)}
                          className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold hover:bg-slate-200"
                        >
                          View
                        </button>
                        <button
                          onClick={() => handleAutoSectioning([student])}
                          className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold hover:bg-emerald-100"
                        >
                          Auto
                        </button>
                        <button
                          onClick={() => handleDeleteStudent(student.id, `${student.firstName} ${student.lastName}`)}
                          className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 text-[10px] font-semibold hover:bg-rose-100"
                        >
                          Del
                        </button>
                      </div>
                    </div>
                  ))
                )
              ) : (
                <div className="py-10 px-4 text-center text-xs text-slate-400">
                  No unassigned SF5 draft records found.
                </div>
              )}
            </div>

            <div className="px-3.5 py-2 bg-slate-900 text-slate-300 text-[11px]">
              Tip: Drag any draft learner or SF5 group onto a section row to assign immediately.
            </div>
          </aside>
        </div>
      )}

      {/* Create / Edit Section Modal */}
      <EnterpriseModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={formData.id ? 'Modify Section' : 'Create New Section'}
        subtitle={`SY ${formData.schoolYear || schoolYear}`}
        size="md"
        footer={
          <>
            <button onClick={() => setIsModalOpen(false)} className="btn-ghost">Discard</button>
            <button onClick={handleSave} className="btn-primary">Save Registry</button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="enterprise-label">Section Name *</label>
            <input
              type="text"
              value={formData.name || ''}
              onChange={e => setFormData({ ...formData, name: e.target.value })}
              className="enterprise-input"
              placeholder="e.g., Diamond"
            />
          </div>
          <div>
            <label className="enterprise-label">Room Assignment</label>
            <input
              type="text"
              value={formData.room || ''}
              onChange={e => setFormData({ ...formData, room: e.target.value })}
              className="enterprise-input"
              placeholder="Bldg 1 - Rm 202"
              list="section-room-options"
            />
            <datalist id="section-room-options">
              {rooms.map(room => <option key={room.id} value={room.name} />)}
            </datalist>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">Grade Level</label>
                <button
                  type="button"
                  onClick={() => setUseManualGrade(!useManualGrade)}
                  className="text-[10px] font-semibold text-blue-600 hover:underline"
                >
                  {useManualGrade ? 'Dropdown' : 'Manual'}
                </button>
              </div>
              {useManualGrade ? (
                <input
                  type="text"
                  value={formData.gradeLevel || ''}
                  onChange={e => setFormData({ ...formData, gradeLevel: e.target.value as GradeLevel })}
                  className="enterprise-input"
                  placeholder="Grade 10"
                />
              ) : (
                <select
                  value={formData.gradeLevel}
                  onChange={e => setFormData({ ...formData, gradeLevel: e.target.value as GradeLevel })}
                  className="enterprise-input"
                >
                  {Object.values(GradeLevel).map(gl => <option key={gl} value={gl}>{gl}</option>)}
                </select>
              )}
            </div>
            <div>
              <label className="enterprise-label">Shift</label>
              <select
                value={formData.shift}
                onChange={e => setFormData({ ...formData, shift: e.target.value as Shift })}
                className="enterprise-input"
              >
                <option value={Shift.AM}>AM (Morning)</option>
                <option value={Shift.PM}>PM (Afternoon)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="enterprise-label">Section Adviser</label>
            <select
              value={formData.adviserId || ''}
              onChange={e => setFormData({ ...formData, adviserId: e.target.value })}
              className="enterprise-input"
            >
              <option value="">-- Select Adviser --</option>
              {eligibleAdvisers.map(t => (
                <option key={t.id} value={t.id}>{t.name} ({t.position})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="enterprise-label">Capacity</label>
            <input
              type="number"
              value={formData.capacity || 30}
              onChange={e => setFormData({ ...formData, capacity: parseInt(e.target.value) || 30 })}
              className="enterprise-input"
            />
          </div>
        </div>
      </EnterpriseModal>

      {/* Draft Student Preview Modal */}
      <EnterpriseModal
        open={!!previewStudent}
        onClose={() => setPreviewStudent(null)}
        title="SF5 Draft Record Inspection"
        subtitle={previewStudent ? `${previewStudent.lastName}, ${previewStudent.firstName}` : ''}
        size="lg"
        footer={
          previewStudent && (
            <>
              <button
                onClick={() => {
                  handleDeleteStudent(previewStudent.id, `${previewStudent.firstName} ${previewStudent.lastName}`);
                  setPreviewStudent(null);
                }}
                className="btn-danger"
              >
                Delete Record
              </button>
              <button
                onClick={() => {
                  handleAutoSectioning([previewStudent]);
                  setPreviewStudent(null);
                }}
                className="btn-primary"
              >
                Auto-Section Now
              </button>
            </>
          )
        }
      >
        {previewStudent && (
          <div className="border border-slate-200 rounded-md overflow-hidden">
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600 w-44">Full Name</td>
                  <td className="px-3 py-2 font-semibold text-slate-900 uppercase">{previewStudent.lastName}, {previewStudent.firstName}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">LRN</td>
                  <td className="px-3 py-2 font-mono text-blue-700">{previewStudent.lrn}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">Sex</td>
                  <td className="px-3 py-2">{previewStudent.gender}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">Target Grade &amp; SY</td>
                  <td className="px-3 py-2">{previewStudent.gradeLevel} ({previewStudent.schoolYear})</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">Previous Section</td>
                  <td className="px-3 py-2">{previewStudent.previousSection || 'N/A'}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">Birth Date &amp; Age (Jun)</td>
                  <td className="px-3 py-2">
                    {previewStudent.dateOfBirth || '—'}{' '}
                    {previewStudent.dateOfBirth ? (
                      <span className="text-slate-500">
                        (Age {computeAgeAsOfFirstFridayJune(previewStudent.dateOfBirth, previewStudent.schoolYear || schoolYear)})
                      </span>
                    ) : null}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">Mother Tongue / Religion</td>
                  <td className="px-3 py-2">
                    {[previewStudent.motherTongue, previewStudent.religion, previewStudent.ipGroup].filter(Boolean).join(' · ') || '—'}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">SF1 Address</td>
                  <td className="px-3 py-2">
                    {[previewStudent.addressStreet, previewStudent.addressBarangay, previewStudent.addressCity, previewStudent.addressProvince]
                      .filter(Boolean)
                      .join(', ') || previewStudent.address || '—'}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">SF1 Remark Indicator</td>
                  <td className="px-3 py-2 font-semibold text-indigo-700">{previewStudent.sf1Remarks || 'None'}</td>
                </tr>
                {previewStudent.gradeLevel.toLowerCase().includes('kinder') ? (
                  <>
                    <tr>
                      <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">Standard Score</td>
                      <td className="px-3 py-2 tabular-nums">{previewStudent.kinderStandardScore || '—'}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">Interpretation</td>
                      <td className="px-3 py-2">{previewStudent.kinderInterpretation || '—'}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">Appraisal</td>
                      <td className="px-3 py-2">{previewStudent.kinderAppraisal || '—'}</td>
                    </tr>
                  </>
                ) : (
                  <>
                    <tr>
                      <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">General Average</td>
                      <td className="px-3 py-2 tabular-nums">{previewStudent.generalAverage || '—'}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">Action Taken</td>
                      <td className="px-3 py-2">{previewStudent.actionTaken || '—'}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 bg-slate-50 font-semibold text-slate-600">Deficiencies</td>
                      <td className="px-3 py-2">{previewStudent.didNotMeetExpectations || 'None'}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        )}
      </EnterpriseModal>

      {/* Draft Group Preview Modal */}
      <EnterpriseModal
        open={!!previewGroup}
        onClose={() => setPreviewGroup(null)}
        title={previewGroup ? `SF5 Draft Group: ${previewGroup.name}` : ''}
        subtitle={previewGroup ? `${previewGroup.students.length} records in source group` : ''}
        size="xl"
        footer={
          previewGroup && (
            <>
              <button
                onClick={() => {
                  handleBulkDeleteDrafts(previewGroup.students, previewGroup.name);
                  setPreviewGroup(null);
                }}
                className="btn-danger"
              >
                Delete Group
              </button>
              <button
                onClick={() => {
                  handleAutoSectioning(previewGroup.students);
                  setPreviewGroup(null);
                }}
                className="btn-primary"
              >
                Auto-Section Group ({previewGroup.students.length})
              </button>
            </>
          )
        }
      >
        {previewGroup && (
          <DataTable
            data={previewGroup.students}
            getRowId={s => s.id}
            defaultPageSize={25}
            enableDensityToggle={false}
            enableColumnVisibility={false}
            columns={[
              { id: 'lrn', header: 'LRN', sortValue: s => s.lrn, cell: s => <span className="font-mono text-[11px]">{s.lrn}</span> },
              { id: 'name', header: 'Name', sortValue: s => `${s.lastName}, ${s.firstName}`, cell: s => <span className="font-semibold uppercase">{s.lastName}, {s.firstName}</span> },
              { id: 'gender', header: 'Sex', align: 'center', sortValue: s => s.gender, cell: s => s.gender.charAt(0) },
              { id: 'avg', header: 'Average / Score', align: 'center', sortValue: s => s.generalAverage || s.kinderStandardScore || 0, cell: s => <span className="tabular-nums">{s.generalAverage || s.kinderStandardScore || '—'}</span> },
              {
                id: 'status',
                header: 'Status',
                sortValue: s => s.actionTaken || s.kinderAppraisal || '',
                cell: s => (
                  <StatusBadge tone={s.actionTaken?.includes('PROMOTED') || s.kinderAppraisal?.includes('READY') ? 'green' : 'amber'}>
                    {s.actionTaken || s.kinderAppraisal || 'N/A'}
                  </StatusBadge>
                ),
              },
            ]}
          />
        )}
      </EnterpriseModal>

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { size: A4 portrait; margin: 0.4in; }
          body { background: white !important; -webkit-print-color-adjust: exact; margin: 0; padding: 0; }
          #root main header, #root nav, .no-print { display: none !important; }
          #root main { padding: 0 !important; margin: 0 !important; overflow: visible !important; }
        }
      `,
      }} />
    </div>
  );
};

export default SectionsPage;
