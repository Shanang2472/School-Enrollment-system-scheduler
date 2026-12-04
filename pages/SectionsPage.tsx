
import React, { useState, useMemo, useEffect } from 'react';
import { db } from '../db';
import { Section, Teacher, GradeLevel, Shift, Student } from '../types';

interface SectionsPageProps {
  schoolYear: string;
}

const SectionsPage: React.FC<SectionsPageProps> = ({ schoolYear }) => {
  const [sections, setSections] = useState<Section[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [draftSearch, setDraftSearch] = useState('');
  const [dragOverSectionId, setDragOverSectionId] = useState<string | null>(null);
  const [draftViewMode, setDraftViewMode] = useState<'all' | 'grouped'>('all');
  const [expandedDraftGroups, setExpandedDraftGroups] = useState<string[]>([]);
  const [previewStudent, setPreviewStudent] = useState<Student | null>(null);
  const [previewGroup, setPreviewGroup] = useState<{ name: string, students: Student[] } | null>(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [sectionsData, teachersData, studentsData] = await Promise.all([
          db.getSections(schoolYear),
          db.getTeachers(),
          db.getStudents(schoolYear)
        ]);
        setSections(sectionsData);
        setTeachers(teachersData);
        setAllStudents(studentsData);
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [schoolYear]);

  // Enrolled students for counts and list
  const enrolledStudents = useMemo(() => 
    allStudents.filter(s => s.enrollmentStatus !== 'DRAFT' && s.sectionId),
    [allStudents]
  );

  // Unassigned SF5 Drafts for the sidebar
  const draftStudents = useMemo(() => 
    allStudents.filter(s => s.enrollmentStatus === 'DRAFT' && !s.sectionId)
               .filter(s => {
                 const search = draftSearch.toLowerCase();
                 return s.lastName.toLowerCase().includes(search) || s.firstName.toLowerCase().includes(search) || s.lrn.includes(search);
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
      // Desired behavior: split SF5 drafts per originating SF5 section “folder”/record.
      // We use:
      // 1) importBatch (SF5 file name) when available (best source for “folder” separation)
      // 2) previousSection when importBatch is missing
      // 3) fallback to gradeLevel only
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
          sectionId: sectionId,
          enrollmentStatus: 'ENROLLED' as const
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
        console.error("Bulk enrollment failed", err);
        alert("Failed to enroll group of students.");
      }
      return;
    }

    if (!studentId) return;

    const student = allStudents.find(s => s.id === studentId);
    if (!student) return;

    try {
      const updatedStudent: Student = {
        ...student,
        sectionId: sectionId,
        enrollmentStatus: 'ENROLLED'
      };

      await db.saveStudents([updatedStudent]);
      setAllStudents(prev => prev.map(s => s.id === studentId ? updatedStudent : s));
    } catch (err) {
      console.error("Enrollment failed", err);
      alert("Failed to enroll student.");
    }
  };
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [selectedProfileSection, setSelectedProfileSection] = useState<Section | null>(null);
  const [formData, setFormData] = useState<Partial<Section>>({
    name: '',
    gradeLevel: GradeLevel.G1,
    adviserId: '',
    room: '',
    shift: Shift.AM,
    capacity: 30
  });
  const [useManualGrade, setUseManualGrade] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const eligibleAdvisers = useMemo(() =>
    teachers.filter(t => t.isAdviserEligible),
    [teachers]);

  const filteredSections = useMemo(() => {
    return sections.filter(section => {
      const adviser = teachers.find(t => t.id === section.adviserId);
      const searchLower = searchTerm.toLowerCase();
      return (
        section.name.toLowerCase().includes(searchLower) ||
        section.gradeLevel.toLowerCase().includes(searchLower) ||
        (adviser && adviser.name.toLowerCase().includes(searchLower))
      );
    });
  }, [sections, searchTerm, teachers]);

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
      status: formData.adviserId ? 'OK' : 'PENDING'
    };

    const updated = formData.id
      ? sections.map(s => s.id === formData.id ? newSection : s)
      : [...sections, newSection];

    setSections(updated);
    db.saveSections(updated);
    setIsModalOpen(false);
  };

  const handleAutoSectioning = async (studentsToProcess: Student[]) => {
    if (studentsToProcess.length === 0) return;

    // Refresh data to get most accurate counts
    const [latestSections, latestStudents] = await Promise.all([
      db.getSections(schoolYear),
      db.getStudents(schoolYear)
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
      if (current === GradeLevel.KINDER) return GradeLevel.G1;
      if (current === GradeLevel.G1) return GradeLevel.G2;
      if (current === GradeLevel.G2) return GradeLevel.G3;
      if (current === GradeLevel.G3) return GradeLevel.G4;
      if (current === GradeLevel.G4) return GradeLevel.G5;
      if (current === GradeLevel.G5) return GradeLevel.G6;
      if (current === GradeLevel.G6) return GradeLevel.G7;
      if (current === GradeLevel.G7) return GradeLevel.G8;
      if (current === GradeLevel.G8) return GradeLevel.G9;
      if (current === GradeLevel.G9) return GradeLevel.G10;
      if (current === GradeLevel.G10) return GradeLevel.G11;
      if (current === GradeLevel.G11) return GradeLevel.G12;
      return current;
    };

    let assignedCount = 0;
    const updates: Student[] = [];

    for (const student of studentsToProcess) {
      // Logic for promotion
      const isPromoted = student.kinderAppraisal === 'GRADE ONE READY' || 
                         (student.actionTaken && (
                           student.actionTaken.toUpperCase().includes('PROMOTED') || 
                           student.actionTaken.toUpperCase().includes('CONDITIONAL')
                         ));
      
      const targetGL = isPromoted ? getNextGL(student.gradeLevel as string) : student.gradeLevel as string;

      const availableSections = sectionsByGrade[targetGL]?.filter(sec => 
        currentCounts[sec.id] < sec.capacity
      ) || [];

      if (availableSections.length > 0) {
        // Balance distribution: pick section with most space
        const bestSection = availableSections.sort((a, b) => currentCounts[a.id] - currentCounts[b.id])[0];
        
        updates.push({
          ...student,
          gradeLevel: targetGL as GradeLevel,
          sectionId: bestSection.id,
          enrollmentStatus: 'ENROLLED'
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
      alert(`Auto-sectioned ${assignedCount} students. ${studentsToProcess.length - assignedCount} remained unassigned due to capacity limits.`);
    } else {
      alert('No students could be assigned. Check section capacities and grade levels.');
    }
  };

  const unenrollAllStudents = async (sectionId: string) => {
    const studentsInSection = allStudents.filter(s => s.sectionId === sectionId);
    if (studentsInSection.length === 0) return alert('No students found in this section.');

    if (!confirm(`Are you sure you want to unenroll all ${studentsInSection.length} students from this section? They will be moved back to the SF5 Draft Library.`)) return;

    try {
      const updatedStudents = studentsInSection.map(student => ({
        ...student,
        sectionId: null,
        enrollmentStatus: 'DRAFT' as const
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
      alert('Failed to unenroll students. Please try again.');
    }
  };

  const deleteSection = async (id: string) => {
    if (!confirm('Are you sure? This will unenroll students in this section.')) return;

    try {
      // Delete section from database
      await db.deleteSection(id);

      // Unenroll students from this section
      const studentsInSection = allStudents.filter(s => s.sectionId === id);
      if (studentsInSection.length > 0) {
        const updatedStudents = studentsInSection.map(student => ({ ...student, sectionId: null, enrollmentStatus: 'DRAFT' as const }));
        await db.saveStudents(updatedStudents);
        
        // Update local state for these students
        setAllStudents(prev => prev.map(s => s.sectionId === id ? { ...s, sectionId: null, enrollmentStatus: 'DRAFT' } : s));
      }

      // Update local sections state
      const updatedSections = sections.filter(s => s.id !== id);
      setSections(updatedSections);

    } catch (error) {
      console.error('Failed to delete section:', error);
      alert('Failed to delete section. Please try again.');
    }
  };

  const openProfile = (section: Section) => {
    setSelectedProfileSection(section);
    setIsProfileOpen(true);
  };

  const handlePrintProfile = () => {
    window.print();
  };

  const handleDeleteStudent = async (studentId: string, name: string) => {
    if (!confirm(`Are you sure you want to permanently delete the record for ${name}?`)) return;
    
    try {
      await db.deleteStudent(studentId);
      setAllStudents(prev => prev.filter(s => s.id !== studentId));
    } catch (err) {
      console.error("Delete failed", err);
      alert("Failed to delete student record.");
    }
  };

  const handleBulkDeleteDrafts = async (studentsToDelete: Student[], groupName?: string) => {
    const count = studentsToDelete.length;
    if (count === 0) return;

    if (!confirm(`Are you sure you want to permanently delete all ${count} records ${groupName ? `from "${groupName}"` : 'in the Drafts Library'}?\n\nThis action cannot be undone and will allow you to re-promote or re-import these students.`)) return;

    try {
      // Delete from DB one by one or via bulk if available. 
      // Assuming db.deleteStudent takes an ID.
      await Promise.all(studentsToDelete.map(s => db.deleteStudent(s.id)));
      
      const idsToDelete = studentsToDelete.map(s => s.id);
      setAllStudents(prev => prev.filter(s => !idsToDelete.includes(s.id)));
      alert(`Successfully deleted ${count} records.`);
    } catch (err) {
      console.error("Bulk delete failed", err);
      alert("Failed to delete records.");
    }
  };

  const handleDeleteDuplicates = async () => {
    if (!confirm('This will delete all duplicate sections (keeping only the oldest of each duplicate set). Students in deleted sections will be unassigned. Continue?')) return;

    try {
      const result = await db.deleteDuplicateSections();
      alert(result.message);
      // Refresh the sections list
      const sectionsData = await db.getSections(schoolYear);
      setSections(sectionsData);
    } catch (error) {
      console.error('Failed to delete duplicates:', error);
      alert('Failed to delete duplicate sections. Please try again.');
    }
  };

  // Get students for a specific section
  const getSectionStudents = (sectionId: string) => {
    return enrolledStudents.filter(s => s.sectionId === sectionId)
      .sort((a, b) => a.lastName.localeCompare(b.lastName));
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-400">Loading sections...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 no-print">
        <h2 className="text-xl font-bold text-gray-800">Sections & Advisories</h2>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleDeleteDuplicates}
            className="bg-red-600 text-white px-4 py-2 rounded-xl font-semibold flex items-center space-x-2 hover:bg-red-700 transition-all shadow-lg shadow-red-200 text-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            <span>Delete Duplicates</span>
          </button>
          <button
            onClick={() => {
              setFormData({ gradeLevel: GradeLevel.G1, shift: Shift.AM, capacity: 30, room: '', schoolYear });
              setIsModalOpen(true);
            }}
            className="bg-blue-600 text-white px-4 py-2 rounded-xl font-semibold flex items-center space-x-2 hover:bg-blue-700 transition-all shadow-lg shadow-blue-200 text-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
            <span>Create Section</span>
          </button>
        </div>
      </div>
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Main Content: Sections Grid */}
        <div className="flex-1">
          <div className="bg-white p-4 rounded-3xl border border-gray-100 shadow-sm flex items-center gap-3 no-print mb-6">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="Search sections, grades, or advisers..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-gray-50 border-2 border-gray-100 rounded-2xl py-3 pl-12 pr-4 text-sm font-bold focus:border-blue-500 outline-none transition-all"
              />
              <svg className="w-5 h-5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 no-print">
            {filteredSections.map(section => {
              const adviser = teachers.find(t => t.id === section.adviserId);
              const studentCount = enrolledStudents.filter(s => s.sectionId === section.id).length;
              const isDragOver = dragOverSectionId === section.id;

          return (
              <div 
                key={section.id} 
                onDragOver={(e) => { e.preventDefault(); setDragOverSectionId(section.id); }}
                onDragLeave={() => setDragOverSectionId(null)}
                onDrop={(e) => handleDropOnSection(e, section.id)}
                className={`bg-white rounded-3xl shadow-sm border p-5 lg:p-6 flex flex-col justify-between group transition-all duration-300 ${isDragOver ? 'border-blue-500 ring-4 ring-blue-500/10 scale-[1.02] bg-blue-50/30' : 'border-gray-100 hover:shadow-xl hover:border-blue-100'}`}
              >
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <span className="text-[10px] font-black text-blue-600 bg-blue-50 px-2 py-1 rounded-md mb-2 inline-block uppercase tracking-widest">
                      {(() => {
                        if (section.gradeLevel && section.gradeLevel !== 'Unknown') return section.gradeLevel;
                        const parts = section.name.toUpperCase().split('-');
                        const numPart = parts.find(p => !isNaN(parseInt(p)));
                        if (numPart) return `Grade ${parseInt(numPart)}`;
                        return section.gradeLevel || 'Unknown';
                      })()}
                    </span>
                    <h3 className="text-xl font-black text-gray-900 tracking-tight">{section.name}</h3>
                  </div>
                  <div className={`px-2 py-1 rounded-md text-[9px] font-black uppercase tracking-tighter ${section.status === 'OK' ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}>
                    {section.status}
                  </div>
                </div>

                <div className="space-y-3 mb-6">
                  <div className="flex items-center space-x-3 text-sm text-gray-500 font-medium">
                    <div className="w-8 h-8 rounded-lg bg-gray-50 flex items-center justify-center text-gray-400">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
                    </div>
                    <span>{section.room}</span>
                  </div>
                  <div className="flex items-center space-x-3 text-sm text-gray-500 font-medium">
                    <div className="w-8 h-8 rounded-lg bg-gray-50 flex items-center justify-center text-gray-400">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    </div>
                    <span>{section.shift} Shift</span>
                  </div>
                  <div className="flex items-center space-x-3 text-sm text-gray-500 font-medium">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs ${adviser ? 'bg-indigo-50 text-indigo-600' : 'bg-red-50 text-red-400'}`}>
                      {adviser ? adviser.name.charAt(0) : '?'}
                    </div>
                    <span className={adviser ? 'text-gray-900 font-bold' : 'text-red-400 italic'}>
                      {adviser ? adviser.name : 'No Adviser Assigned'}
                    </span>
                  </div>
                </div>

                <div className="mb-6">
                  <div className="flex justify-between text-[10px] font-black uppercase text-gray-400 mb-1.5">
                    <span>Enrolled Students</span>
                    <span>{studentCount} / {section.capacity}</span>
                  </div>
                  <div className="h-1.5 w-full bg-gray-50 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-700 ${studentCount / section.capacity > 0.9 ? 'bg-red-500' : 'bg-blue-600'}`}
                      style={{ width: `${(studentCount / section.capacity) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex space-x-2 pt-4 border-t border-gray-50">
                <button
                  onClick={() => openProfile(section)}
                  className="p-2.5 bg-gray-900 text-white rounded-xl hover:bg-black transition-all group/btn"
                  title="View & Print Profile"
                >
                  <svg className="w-5 h-5 group-hover/btn:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                </button>
                <button
                  onClick={() => { setFormData(section); setIsModalOpen(true); }}
                  className="flex-1 bg-blue-50 text-blue-700 font-bold text-xs uppercase py-2.5 rounded-xl hover:bg-blue-100 transition-all"
                >
                  Modify
                </button>
                <button
                  onClick={() => unenrollAllStudents(section.id)}
                  className="p-2.5 text-orange-400 hover:text-orange-600 hover:bg-orange-50 rounded-xl transition-all"
                  title="Unenroll All (Move to Drafts)"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 15v-1a4 4 0 00-4-4H8m0 0l3 3m-3-3l3-3m9 14V5a2 2 0 00-2-2H6a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
                </button>
                <button
                  onClick={() => deleteSection(section.id)}
                  className="p-2.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                </button>
              </div>
            </div>
          );
        })}
          </div>
        </div>

        {/* SF5 Draft Library Sidebar */}
        <div className="w-full lg:w-80 no-print">
          <div className="bg-white rounded-3xl border border-gray-100 shadow-xl overflow-hidden sticky top-6">
            <div className="p-6 border-b border-gray-50 bg-gray-50/50">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                  SF5 Drafts Library
                </h3>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => handleBulkDeleteDrafts(draftStudents)}
                    className="p-1.5 bg-rose-100 text-rose-600 rounded-lg hover:bg-rose-600 hover:text-white transition-all shadow-sm group/delete"
                    title="Bulk Delete All Drafts"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  </button>
                  <button 
                    onClick={() => handleAutoSectioning(draftStudents)}
                    className="p-1.5 bg-blue-100 text-blue-600 rounded-lg hover:bg-blue-600 hover:text-white transition-all shadow-sm group/auto"
                    title="Auto-section All Drafts"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                  </button>
                  <span className="bg-blue-100 text-blue-600 text-[10px] font-black px-2 py-0.5 rounded-full">{draftStudents.length}</span>
                </div>
              </div>
              <div className="flex gap-2 mb-3">
                <button 
                  onClick={() => setDraftViewMode('all')}
                  className={`flex-1 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${draftViewMode === 'all' ? 'bg-blue-600 text-white shadow-md' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
                >
                  All Records
                </button>
                <button 
                  onClick={() => setDraftViewMode('grouped')}
                  className={`flex-1 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${draftViewMode === 'grouped' ? 'bg-blue-600 text-white shadow-md' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
                >
                  Full SF5
                </button>
              </div>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search students..."
                  value={draftSearch}
                  onChange={(e) => setDraftSearch(e.target.value)}
                  className="w-full bg-white border border-gray-100 rounded-xl py-2 pl-9 pr-4 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all shadow-sm"
                />
                <svg className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
            </div>

            <div className="max-h-[calc(100vh-280px)] overflow-y-auto p-4 space-y-3 custom-scrollbar">
              {draftStudents.length > 0 ? (
                draftViewMode === 'grouped' ? (
                  Object.keys(groupedDraftStudents).sort().map(groupName => (
                    <div 
                      key={groupName} 
                      className="mb-2 border border-transparent rounded-xl hover:border-blue-200 transition-all cursor-grab active:cursor-grabbing"
                      draggable
                      onDragStart={(e) => handleGroupDragStart(e, groupName)}
                    >
                      <button
                        onClick={() => setExpandedDraftGroups(prev => prev.includes(groupName) ? prev.filter(g => g !== groupName) : [...prev, groupName])}
                        className="w-full flex items-center justify-between p-3 bg-gray-50 border border-gray-100 hover:bg-blue-50 hover:border-blue-100 rounded-xl transition-all text-left"
                      >
                        <div className="flex items-center gap-2">
                          <div className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${expandedDraftGroups.includes(groupName) ? 'bg-blue-500 text-white' : 'bg-white text-gray-400 border border-gray-200'}`}>
                            <svg className={`w-3 h-3 transition-transform duration-200 ${expandedDraftGroups.includes(groupName) ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M9 5l7 7-7 7" /></svg>
                          </div>
                          <span className="text-[11px] font-black text-gray-800 uppercase tracking-tight truncate max-w-[150px]">{groupName}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button 
                            onClick={(e) => { e.stopPropagation(); setPreviewGroup({ name: groupName, students: groupedDraftStudents[groupName] }); }}
                            className="p-1 bg-gray-100 text-gray-500 rounded hover:bg-gray-200 transition-all opacity-0 group-hover:opacity-100"
                            title="Preview this group"
                          >
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleBulkDeleteDrafts(groupedDraftStudents[groupName], groupName); }}
                            className="p-1 bg-rose-50 text-rose-500 rounded hover:bg-rose-500 hover:text-white transition-all opacity-0 group-hover:opacity-100"
                            title="Delete this group"
                          >
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleAutoSectioning(groupedDraftStudents[groupName]); }}
                            className="p-1 bg-blue-50 text-blue-500 rounded hover:bg-blue-500 hover:text-white transition-all opacity-0 group-hover:opacity-100"
                            title="Auto-section this group"
                          >
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                          </button>
                          <span className="text-[10px] font-bold text-blue-600 bg-white border border-blue-100 px-2 py-0.5 rounded-md shadow-sm">{groupedDraftStudents[groupName].length}</span>
                        </div>
                      </button>
                      
                      <div className={`overflow-hidden transition-all duration-300 ${expandedDraftGroups.includes(groupName) ? 'max-h-[2000px] opacity-100 mt-2' : 'max-h-0 opacity-0'}`}>
                        <div className="pl-4 pr-1 py-1 border-l-2 border-gray-100 ml-3 space-y-2">
                          {groupedDraftStudents[groupName].map(student => (
                            <div
                              key={student.id}
                              draggable
                              onDragStart={(e) => handleDragStart(e, student.id)}
                              className="bg-white border border-gray-100 p-3 rounded-xl cursor-grab active:cursor-grabbing hover:border-blue-500 hover:shadow-md transition-all group relative"
                            >
                              <div className="flex items-center gap-3">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-[10px] ${student.gender === 'Male' ? 'bg-blue-50 text-blue-600' : 'bg-pink-50 text-pink-600'}`}>
                                  {student.lastName.charAt(0)}
                                </div>
                                <div>
                                  <div className="text-[10px] font-black text-gray-900 uppercase leading-none mb-1">{student.lastName}, {student.firstName}</div>
                                  <div className="text-[8px] font-bold text-gray-400 font-mono tracking-tighter">{student.lrn}</div>
                                </div>
                              </div>
                              <div className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                                <button 
                                  onClick={() => setPreviewStudent(student)}
                                  className="w-5 h-5 rounded-md bg-gray-100 text-gray-500 flex items-center justify-center hover:bg-gray-200 shadow-sm"
                                  title="Preview record"
                                >
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                                </button>
                                <button 
                                  onClick={() => handleDeleteStudent(student.id, `${student.firstName} ${student.lastName}`)}
                                  className="w-5 h-5 rounded-md bg-rose-500 text-white flex items-center justify-center hover:bg-rose-600 shadow-sm"
                                  title="Delete student record"
                                >
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                </button>
                                <button 
                                  onClick={() => handleAutoSectioning([student])}
                                  className="w-5 h-5 rounded-md bg-emerald-500 text-white flex items-center justify-center hover:bg-emerald-600 shadow-sm"
                                  title="Auto-section student"
                                >
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" /></svg>
                                </button>
                                <div className="w-5 h-5 rounded-md bg-blue-500 text-white flex items-center justify-center">
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M12 4v16m8-8H4" /></svg>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  draftStudents.map(student => (
                    <div
                      key={student.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, student.id)}
                      className="bg-white border border-gray-100 p-4 rounded-2xl cursor-grab active:cursor-grabbing hover:border-blue-500 hover:shadow-lg transition-all group relative"
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-xs ${student.gender === 'Male' ? 'bg-blue-50 text-blue-600' : 'bg-pink-50 text-pink-600'}`}>
                          {student.lastName.charAt(0)}
                        </div>
                        <div>
                          <div className="text-[11px] font-black text-gray-900 uppercase leading-none mb-1">{student.lastName}, {student.firstName}</div>
                          <div className="text-[9px] font-bold text-gray-400 font-mono tracking-tighter">{student.lrn}</div>
                        </div>
                      </div>
                      
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-2">
                        <button 
                          onClick={() => setPreviewStudent(student)}
                          className="w-8 h-8 rounded-xl bg-gray-100 text-gray-500 flex items-center justify-center hover:bg-gray-200 shadow-lg shadow-gray-200 transition-all active:scale-90"
                          title="Preview record"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                        </button>
                        <button 
                          onClick={() => handleDeleteStudent(student.id, `${student.firstName} ${student.lastName}`)}
                          className="w-8 h-8 rounded-xl bg-rose-500 text-white flex items-center justify-center hover:bg-rose-600 shadow-lg shadow-rose-200 transition-all active:scale-90"
                          title="Delete student record"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        </button>
                        <button 
                          onClick={() => handleAutoSectioning([student])}
                          className="w-8 h-8 rounded-xl bg-emerald-500 text-white flex items-center justify-center hover:bg-emerald-600 shadow-lg shadow-emerald-200 transition-all active:scale-90"
                          title="Auto-section student"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" /></svg>
                        </button>
                        <div className="w-8 h-8 rounded-xl bg-blue-500 text-white flex items-center justify-center shadow-lg shadow-blue-200">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M12 4v16m8-8H4" /></svg>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-gray-100 text-gray-500 rounded">{student.gradeLevel}</span>
                        {student.previousSection && (
                          <span className="text-[8px] font-black uppercase px-1.5 py-0.5 bg-blue-50 text-blue-600 rounded truncate max-w-[120px]">{student.previousSection}</span>
                        )}
                      </div>
                    </div>
                  ))
                )
              ) : (
                <div className="py-12 text-center">
                  <div className="w-12 h-12 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-3">
                    <svg className="w-6 h-6 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                  </div>
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-6">No unassigned SF5 records found.</p>
                </div>
              )}
            </div>
            
            <div className="p-6 bg-blue-600 text-white">
              <p className="text-[10px] font-black uppercase tracking-widest mb-1 opacity-80 italic">Pro Tip:</p>
              <p className="text-[10px] font-bold leading-tight">Drag a student card and drop it onto any section to enroll them instantly.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Section Edit/Create Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[60] no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl overflow-y-auto max-h-[90vh] animate-in zoom-in-95 duration-300">
            <h3 className="text-xl sm:text-2xl font-black text-gray-900 mb-6 sm:mb-8 tracking-tight italic">{formData.id ? 'Modify Section' : 'Create New Section'}</h3>
            <div className="space-y-5">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Section Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  placeholder="e.g., Diamond"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Room Assignment</label>
                <input
                  type="text"
                  value={formData.room}
                  onChange={e => setFormData({ ...formData, room: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  placeholder="Bldg 1 - Rm 202"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center ml-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Grade Level</label>
                    <button 
                      type="button"
                      onClick={() => setUseManualGrade(!useManualGrade)}
                      className="text-[9px] font-black text-blue-500 uppercase tracking-widest hover:underline"
                    >
                      {useManualGrade ? 'Switch to Dropdown' : 'Manual Entry'}
                    </button>
                  </div>
                  {useManualGrade ? (
                    <input
                      type="text"
                      value={formData.gradeLevel}
                      onChange={e => setFormData({ ...formData, gradeLevel: e.target.value as GradeLevel })}
                      className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                      placeholder="e.g., Grade 10"
                    />
                  ) : (
                    <select
                      value={formData.gradeLevel}
                      onChange={e => setFormData({ ...formData, gradeLevel: e.target.value as GradeLevel })}
                      className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all appearance-none"
                    >
                      {Object.values(GradeLevel).map(gl => (
                        <option key={gl} value={gl}>{gl}</option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Shift</label>
                  <select
                    value={formData.shift}
                    onChange={e => setFormData({ ...formData, shift: e.target.value as Shift })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all appearance-none"
                  >
                    <option value={Shift.AM}>AM (Morning)</option>
                    <option value={Shift.PM}>PM (Afternoon)</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Section Adviser</label>
                <select
                  value={formData.adviserId || ''}
                  onChange={e => setFormData({ ...formData, adviserId: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all appearance-none"
                >
                  <option value="">-- Select Adviser --</option>
                  {eligibleAdvisers.map(t => (
                    <option key={t.id} value={t.id}>{t.name} ({t.position})</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Capacity</label>
                <input
                  type="number"
                  value={formData.capacity}
                  onChange={e => setFormData({ ...formData, capacity: parseInt(e.target.value) })}
                  className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                />
              </div>
            </div>
            <div className="mt-10 flex space-x-4">
              <button
                onClick={() => setIsModalOpen(false)}
                className="flex-1 py-4 text-sm font-black text-gray-400 uppercase tracking-widest hover:bg-gray-50 rounded-2xl transition-all"
              >
                Discard
              </button>
              <button
                onClick={handleSave}
                className="flex-[2] bg-blue-600 text-white py-4 rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl shadow-blue-500/20 hover:bg-blue-700 active:scale-95 transition-all"
              >
                Save Registry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Section Profile / Print View Modal */}
      {isProfileOpen && selectedProfileSection && (
        <div className="fixed inset-0 bg-white z-[100] overflow-y-auto p-4 md:p-12 print:p-0 print:static print:overflow-visible">
          <div className="max-w-4xl mx-auto space-y-8 print:space-y-0 print:max-w-none print:w-full">
            <div className="flex justify-between items-center no-print sticky top-0 bg-white/80 backdrop-blur-md py-4 border-b border-gray-100 mb-8 px-4 z-10">
              <button
                onClick={() => setIsProfileOpen(false)}
                className="flex items-center space-x-2 text-gray-500 font-bold hover:text-black transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
                <span>Back to Management</span>
              </button>
              <button
                onClick={handlePrintProfile}
                className="bg-gray-900 text-white px-8 py-3 rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl hover:bg-black transition-all active:scale-95"
              >
                Print Formal Record
              </button>
            </div>

            {/* FORMAL DOCUMENT START */}
            <div className="bg-white p-8 md:p-16 border-2 border-gray-50 shadow-2xl rounded-[3rem] print:shadow-none print:border-none print:p-0 print:rounded-none flex flex-col min-h-[11.69in] w-full">
              {/* Letterhead */}
              <div className="text-center mb-12 border-b-2 border-black pb-8">
                <p className="text-[10px] uppercase font-bold text-gray-400 tracking-[0.2em] mb-1">Republic of the Philippines</p>
                <p className="text-[18px] font-black uppercase tracking-widest text-gray-900 leading-none">Department of Education</p>
                <div className="flex justify-center space-x-8 mt-2 text-[10px] font-bold text-gray-500 uppercase tracking-widest">
                  <span>Region IV-A CALABARZON</span>
                  <span className="opacity-30">•</span>
                  <span>Division of City Schools</span>
                </div>
                <h2 className="text-3xl font-black mt-10 uppercase tracking-tight italic text-gray-900 leading-none">Official Section Registry</h2>
                <p className="text-xs font-black text-blue-600 uppercase tracking-[0.4em] mt-3">School Year {selectedProfileSection.schoolYear}</p>
              </div>

              {/* Section Details Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-0 mb-8 border-2 border-black rounded-2xl overflow-hidden print:rounded-none">
                <div className="border-r-2 border-b-2 lg:border-b-0 border-black p-5 text-center bg-gray-50 print:bg-white">
                  <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Grade Level</p>
                  <p className="font-black text-gray-800 text-lg uppercase leading-none">{selectedProfileSection.gradeLevel}</p>
                </div>
                <div className="border-r-0 lg:border-r-2 border-b-2 lg:border-b-0 border-black p-5 text-center">
                  <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Section Name</p>
                  <p className="font-black text-gray-800 text-lg uppercase italic leading-none">{selectedProfileSection.name}</p>
                </div>
                <div className="border-r-2 border-black p-5 text-center bg-gray-50 print:bg-white">
                  <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Shift</p>
                  <p className="font-black text-gray-800 text-lg uppercase leading-none">{selectedProfileSection.shift} Shift</p>
                </div>
                <div className="p-5 text-center">
                  <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Room</p>
                  <p className="font-black text-gray-800 text-lg uppercase leading-none">{selectedProfileSection.room}</p>
                </div>
              </div>

              {/* Adviser Box */}
              {(() => {
                const adviser = teachers.find(t => t.id === selectedProfileSection.adviserId);
                return (
                  <div className="mb-8 p-8 bg-gray-900 text-white rounded-[2.5rem] flex flex-col md:flex-row items-center justify-between gap-6 print:bg-white print:text-black print:border-2 print:border-black print:rounded-none overflow-hidden">
                    <div className="text-center md:text-left">
                      <p className="text-[9px] font-black uppercase tracking-[0.4em] opacity-50 print:opacity-100">Designated Section Adviser</p>
                      <h3 className="text-3xl font-black tracking-tight mt-1 uppercase italic">{adviser?.name || 'PENDING ASSIGNMENT'}</h3>
                      <div className="flex flex-wrap justify-center md:justify-start items-center gap-3 mt-4">
                        <span className="text-[9px] font-bold uppercase tracking-widest bg-white/10 px-4 py-1.5 rounded-full print:bg-gray-100">{adviser?.position || 'Teacher Rank'}</span>
                        <span className="text-[9px] font-bold uppercase tracking-widest bg-white/10 px-4 py-1.5 rounded-full print:bg-gray-100">{adviser?.status || 'Active Status'}</span>
                      </div>
                    </div>
                    <div className="flex justify-center flex-wrap gap-8 w-full md:w-auto">
                      <div className="text-center">
                        <span className="block text-3xl font-black leading-none">{getSectionStudents(selectedProfileSection.id).length}</span>
                        <span className="text-[9px] font-black uppercase tracking-widest opacity-50">Enrolled</span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Student Table */}
              <div className="flex-1 overflow-hidden border-2 border-black rounded-2xl print:rounded-none">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-100 text-[10px] font-black text-gray-900 uppercase tracking-widest border-b-2 border-black">
                      <th className="px-6 py-4 w-12 text-center border-r-2 border-black">NO.</th>
                      <th className="px-6 py-4 w-44 border-r-2 border-black">LRN Number</th>
                      <th className="px-6 py-4 border-r-2 border-black">Student Full Name (Surname, Given Name)</th>
                      <th className="px-6 py-4 w-20 text-center">Sex</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-2 divide-black">
                    {getSectionStudents(selectedProfileSection.id).map((student, idx) => (
                      <tr key={student.id} className="print:break-inside-avoid">
                        <td className="px-6 py-3 text-center font-bold text-gray-400 print:text-black border-r-2 border-black">{idx + 1}</td>
                        <td className="px-6 py-3 font-mono text-sm text-gray-700 print:text-black border-r-2 border-black tracking-widest">{student.lrn}</td>
                        <td className="px-6 py-3 font-black text-gray-900 uppercase tracking-tight text-[13px] border-r-2 border-black">
                          {student.lastName}, {student.firstName}
                        </td>
                        <td className="px-6 py-3 text-center font-bold text-sm text-gray-600 print:text-black">
                          {student.gender.charAt(0)}
                        </td>
                      </tr>
                    ))}
                    {getSectionStudents(selectedProfileSection.id).length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-6 py-24 text-center text-gray-400 font-bold italic uppercase tracking-[0.2em]">
                          No official student records found for this registry.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Formal Summary Box */}
              <div className="mt-8 grid grid-cols-2 gap-0 border-2 border-black rounded-2xl overflow-hidden print:rounded-none">
                <div className="p-6 border-r-2 border-black bg-gray-50 print:bg-white text-center">
                  <div className="flex justify-center space-x-12">
                    <div className="text-center">
                      <span className="block text-xl font-black">{getSectionStudents(selectedProfileSection.id).filter(s => s.gender === 'Male').length}</span>
                      <span className="text-[9px] font-black uppercase tracking-widest text-gray-400">Total Males</span>
                    </div>
                    <div className="text-center">
                      <span className="block text-xl font-black">{getSectionStudents(selectedProfileSection.id).filter(s => s.gender === 'Female').length}</span>
                      <span className="text-[9px] font-black uppercase tracking-widest text-gray-400">Total Females</span>
                    </div>
                  </div>
                </div>
                <div className="p-6 text-center flex flex-col items-center justify-center">
                  <p className="text-[9px] font-black uppercase tracking-[0.3em] text-blue-600 mb-1">Final Enrollment Summary</p>
                  <p className="text-4xl font-black text-gray-900 italic leading-none">
                    {getSectionStudents(selectedProfileSection.id).length} Students
                  </p>
                </div>
              </div>

              {/* Signatories */}
              <div className="mt-20 grid grid-cols-1 md:grid-cols-2 gap-16 md:gap-32 px-4 md:px-10 mb-10">
                <div className="text-center">
                  <div className="border-b-2 border-black h-12 flex items-end justify-center">
                    <span className="font-black uppercase tracking-tight text-sm italic">
                      {teachers.find(t => t.id === selectedProfileSection.adviserId)?.name || '__________________________'}
                    </span>
                  </div>
                  <p className="text-[10px] font-black uppercase tracking-widest mt-3 text-gray-900">Certified by: Class Adviser</p>
                </div>
                <div className="text-center">
                  <div className="border-b-2 border-black h-12 flex items-end justify-center">
                    <span className="font-black uppercase tracking-tighter text-sm italic">__________________________</span>
                  </div>
                  <p className="text-[10px] font-black uppercase tracking-widest mt-3 text-gray-900">Noted by: School Head / Principal</p>
                </div>
              </div>

              <div className="mt-auto pt-10 text-center border-t-2 border-gray-100 opacity-20 no-print">
                <p className="text-[9px] font-bold uppercase tracking-[1em] text-gray-900">Official Operational Record Registry</p>
              </div>
            </div>
            {/* FORMAL DOCUMENT END */}
          </div>
        </div>
      )}

      {/* Student/Group Preview Modal */}
      {(previewStudent || previewGroup) && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[100] no-print">
          <div className="bg-white rounded-[2.5rem] max-w-4xl w-full p-8 shadow-2xl overflow-y-auto max-h-[90vh] animate-in zoom-in-95 duration-300">
            <div className="flex justify-between items-center mb-8 border-b border-gray-50 pb-6">
              <div>
                <h3 className="text-2xl font-black text-gray-900 tracking-tight italic uppercase">
                  {previewGroup ? `SF5 Draft Preview: ${previewGroup.name}` : `Student Draft Preview`}
                </h3>
                <p className="text-xs font-black text-blue-600 uppercase tracking-[0.3em] mt-1">Data verification from imported SF5 record</p>
              </div>
              <button 
                onClick={() => { setPreviewStudent(null); setPreviewGroup(null); }}
                className="w-12 h-12 rounded-2xl bg-gray-50 text-gray-400 flex items-center justify-center hover:bg-gray-100 transition-all"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="space-y-6">
              {previewStudent ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-6">
                    <div className="bg-gray-50 p-6 rounded-[2rem] border border-gray-100">
                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-4">Basic Information</p>
                      <div className="space-y-3">
                        <div className="flex justify-between border-b border-gray-200/50 pb-2">
                          <span className="text-[10px] font-bold text-gray-500 uppercase">Full Name</span>
                          <span className="text-sm font-black text-gray-900 uppercase">{previewStudent.lastName}, {previewStudent.firstName}</span>
                        </div>
                        <div className="flex justify-between border-b border-gray-200/50 pb-2">
                          <span className="text-[10px] font-bold text-gray-500 uppercase">LRN</span>
                          <span className="text-sm font-black text-blue-600 font-mono tracking-widest">{previewStudent.lrn}</span>
                        </div>
                        <div className="flex justify-between border-b border-gray-200/50 pb-2">
                          <span className="text-[10px] font-bold text-gray-500 uppercase">Gender</span>
                          <span className="text-sm font-black text-gray-900 uppercase">{previewStudent.gender}</span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-blue-50 p-6 rounded-[2rem] border border-blue-100">
                      <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-4">Current Enrollment Target</p>
                      <div className="space-y-3">
                        <div className="flex justify-between border-b border-blue-200/50 pb-2">
                          <span className="text-[10px] font-bold text-blue-500 uppercase">Grade Level</span>
                          <span className="text-sm font-black text-blue-700 uppercase">{previewStudent.gradeLevel}</span>
                        </div>
                        <div className="flex justify-between border-b border-blue-200/50 pb-2">
                          <span className="text-[10px] font-bold text-blue-500 uppercase">School Year</span>
                          <span className="text-sm font-black text-blue-700">{previewStudent.schoolYear}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div className="bg-purple-50 p-6 rounded-[2rem] border border-purple-100">
                      <p className="text-[10px] font-black text-purple-400 uppercase tracking-widest mb-4">Previous SF5 Data</p>
                      <div className="space-y-3">
                        <div className="flex justify-between border-b border-purple-200/50 pb-2">
                          <span className="text-[10px] font-bold text-purple-500 uppercase">Previous Section</span>
                          <span className="text-sm font-black text-purple-700 uppercase italic">{previewStudent.previousSection || 'N/A'}</span>
                        </div>
                        {previewStudent.gradeLevel.toLowerCase().includes('kinder') ? (
                          <>
                            <div className="flex justify-between border-b border-purple-200/50 pb-2">
                              <span className="text-[10px] font-bold text-purple-500 uppercase">Standard Score</span>
                              <span className="text-sm font-black text-purple-700">{previewStudent.kinderStandardScore || '-'}</span>
                            </div>
                            <div className="flex justify-between border-b border-purple-200/50 pb-2">
                              <span className="text-[10px] font-bold text-purple-500 uppercase">Interpretation</span>
                              <span className="text-sm font-black text-purple-700 uppercase">{previewStudent.kinderInterpretation || '-'}</span>
                            </div>
                            <div className="flex justify-between border-b border-purple-200/50 pb-2">
                              <span className="text-[10px] font-bold text-purple-500 uppercase">Appraisal</span>
                              <span className="text-sm font-black text-purple-700 uppercase">{previewStudent.kinderAppraisal || '-'}</span>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="flex justify-between border-b border-purple-200/50 pb-2">
                              <span className="text-[10px] font-bold text-purple-500 uppercase">General Average</span>
                              <span className="text-sm font-black text-purple-700">{previewStudent.generalAverage || '-'}</span>
                            </div>
                            <div className="flex justify-between border-b border-purple-200/50 pb-2">
                              <span className="text-[10px] font-bold text-purple-500 uppercase">Action Taken</span>
                              <span className="text-sm font-black text-purple-700 uppercase">{previewStudent.actionTaken || '-'}</span>
                            </div>
                            <div className="flex justify-between border-b border-purple-200/50 pb-2">
                              <span className="text-[10px] font-bold text-purple-500 uppercase">Deficiencies</span>
                              <span className="text-sm font-black text-purple-700 uppercase italic">{previewStudent.didNotMeetExpectations || 'None'}</span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                    
                    <div className="flex gap-3">
                      <button 
                        onClick={() => { handleAutoSectioning([previewStudent]); setPreviewStudent(null); }}
                        className="flex-1 bg-blue-600 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl shadow-blue-500/20 hover:bg-blue-700 transition-all active:scale-95"
                      >
                        Auto-Section Now
                      </button>
                      <button 
                        onClick={() => { handleDeleteStudent(previewStudent.id, `${previewStudent.firstName} ${previewStudent.lastName}`); setPreviewStudent(null); }}
                        className="p-4 bg-rose-50 text-rose-600 rounded-2xl hover:bg-rose-100 transition-all"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      </button>
                    </div>
                  </div>
                </div>
              ) : previewGroup ? (
                <div className="space-y-6">
                  <div className="bg-gray-50 rounded-[2rem] border border-gray-100 overflow-hidden">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="bg-gray-100 text-[10px] font-black text-gray-500 uppercase tracking-widest">
                          <th className="px-6 py-4">LRN</th>
                          <th className="px-6 py-4">Name</th>
                          <th className="px-6 py-4">Sex</th>
                          <th className="px-6 py-4">Average</th>
                          <th className="px-6 py-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200/50">
                        {previewGroup.students.map(s => (
                          <tr key={s.id} className="hover:bg-white transition-colors">
                            <td className="px-6 py-3 font-mono text-xs font-bold text-blue-600">{s.lrn}</td>
                            <td className="px-6 py-3 font-black text-gray-800 uppercase text-xs">{s.lastName}, {s.firstName}</td>
                            <td className="px-6 py-3 text-xs font-bold text-gray-500">{s.gender.charAt(0)}</td>
                            <td className="px-6 py-3 text-xs font-black text-purple-600">{s.generalAverage || s.kinderStandardScore || '-'}</td>
                            <td className="px-6 py-3 text-[10px] font-black uppercase">
                              <span className={`px-2 py-1 rounded-md ${s.actionTaken?.includes('PROMOTED') || s.kinderAppraisal?.includes('READY') ? 'bg-emerald-50 text-emerald-600' : 'bg-orange-50 text-orange-600'}`}>
                                {s.actionTaken || s.kinderAppraisal || 'N/A'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex gap-4">
                    <button 
                      onClick={() => { handleAutoSectioning(previewGroup.students); setPreviewGroup(null); }}
                      className="flex-1 bg-blue-600 text-white py-5 rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl shadow-blue-500/20 hover:bg-blue-700 transition-all active:scale-95"
                    >
                      Auto-Section Entire Group ({previewGroup.students.length} Records)
                    </button>
                    <button 
                      onClick={() => { handleBulkDeleteDrafts(previewGroup.students, previewGroup.name); setPreviewGroup(null); }}
                      className="bg-rose-50 text-rose-600 px-8 py-5 rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-rose-100 transition-all active:scale-95"
                    >
                      Delete Group
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { 
            size: A4 portrait; 
            margin: 0; 
          }
          body { 
            background: white !important; 
            -webkit-print-color-adjust: exact;
            margin: 0;
            padding: 0;
          }
          #root main header, #root nav, .no-print { 
            display: none !important; 
          }
          #root main {
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
          }
          .fixed { 
            position: static !important; 
            display: block !important;
            background: white !important;
            padding: 0 !important;
          }
          .bg-white { background: white !important; }
          .bg-gray-900 { background: black !important; color: white !important; }
          table { width: 100% !important; border-collapse: collapse !important; }
          th, td { border-color: black !important; color: black !important; }
          .shadow-2xl, .shadow-xl, .shadow-lg, .shadow-sm { box-shadow: none !important; }
          .rounded-[2.5rem], .rounded-[3rem], .rounded-2xl { border-radius: 0 !important; }
        }
      `}} />
    </div>
  );
};

export default SectionsPage;
