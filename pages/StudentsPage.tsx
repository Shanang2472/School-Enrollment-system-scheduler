
import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db';
import { Student, Section, GradeLevel } from '../types';

interface StudentsPageProps {
  schoolYear: string;
}

const StudentsPage: React.FC<StudentsPageProps> = ({ schoolYear }) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState<Partial<Student>>({
    firstName: '',
    lastName: '',
    lrn: '',
    gender: 'Male',
    gradeLevel: GradeLevel.G1,
    kinderInterpretation: '',
    kinderAppraisal: '',
    enrollmentStatus: 'ENROLLED'
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [filterGrade, setFilterGrade] = useState<string>('ALL');
  const [filterSection, setFilterSection] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL'); // ALL, ENROLLED, DRAFT, RETAINED

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [sourceSY, setSourceSY] = useState('');
  const [importCandidates, setImportCandidates] = useState<Student[]>([]);
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);

  const getNextGradeLevel = (current: GradeLevel | string): GradeLevel => {
    const levels = Object.values(GradeLevel);
    const index = levels.indexOf(current as GradeLevel);
    if (index === -1 || index === levels.length - 1) return current as GradeLevel;
    return levels[index + 1];
  };

  const filteredStudents = useMemo(() => {
    return students.filter(s => {
      const matchesSearch = searchQuery === '' || 
        `${s.firstName} ${s.lastName}`.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.lrn.includes(searchQuery);
      
      const matchesGrade = filterGrade === 'ALL' || s.gradeLevel === filterGrade;
      const matchesSection = filterSection === 'ALL' || 
        (filterSection === 'UNASSIGNED' ? !s.sectionId : s.sectionId === filterSection);
      
      const matchesStatus = filterStatus === 'ALL' || 
        (filterStatus === 'ENROLLED' && s.enrollmentStatus === 'ENROLLED') ||
        (filterStatus === 'DRAFT' && s.enrollmentStatus === 'DRAFT') ||
        (filterStatus === 'RETAINED' && s.actionTaken?.toUpperCase().includes('RETAINED'));

      return matchesSearch && matchesGrade && matchesSection && matchesStatus;
    });
  }, [students, searchQuery, filterGrade, filterSection, filterStatus]);

  useEffect(() => {
    const fetchData = async () => {
      const [studentsData, sectionsData] = await Promise.all([
        db.getStudents(schoolYear),
        db.getSections(schoolYear)
      ]);
      setStudents(studentsData);
      setSections(sectionsData);
    };
    fetchData();
  }, [schoolYear]);

  const runAutoSectioning = async () => {
    let unassignedStudents = students.filter(s => s.enrollmentStatus === 'DRAFT' && !s.sectionId);
    
    if (unassignedStudents.length === 0) {
      alert('No unassigned students found.');
      return;
    }

    if (!confirm(`Attempt to automatically assign ${unassignedStudents.length} students based on their grade level and promotion status?`)) return;

    // Get latest data
    const [latestSections, latestStudents] = await Promise.all([
      db.getSections(schoolYear),
      db.getStudents(schoolYear)
    ]);

    const sectionsByGrade = latestSections.reduce((acc, section) => {
      if (!acc[section.gradeLevel]) acc[section.gradeLevel] = [];
      acc[section.gradeLevel].push(section);
      return acc;
    }, {} as Record<string, Section[]>);

    const currentCounts: Record<string, number> = {};
    latestSections.forEach(s => {
      currentCounts[s.id] = latestStudents.filter(st => st.sectionId === s.id).length;
    });

    const getNextGL = (current: string): string => {
      const levels = [
        GradeLevel.KINDER, GradeLevel.G1, GradeLevel.G2, GradeLevel.G3, 
        GradeLevel.G4, GradeLevel.G5, GradeLevel.G6, GradeLevel.G7, 
        GradeLevel.G8, GradeLevel.G9, GradeLevel.G10, GradeLevel.G11, GradeLevel.G12
      ];
      const index = levels.indexOf(current as GradeLevel);
      if (index === -1 || index === levels.length - 1) return current;
      return levels[index + 1];
    };

    let assignedCount = 0;
    const updatedStudents = [...students];

    for (const student of unassignedStudents) {
      // Use the grade level already assigned to the student for this school year
      const targetGL = student.gradeLevel as string;

      const availableSections = sectionsByGrade[targetGL]?.filter(s =>
        currentCounts[s.id] < s.capacity
      ) || [];

      if (availableSections.length > 0) {
        const bestSection = availableSections.sort((a, b) => currentCounts[a.id] - currentCounts[b.id])[0];
        
        const idx = updatedStudents.findIndex(s => s.id === student.id);
        if (idx !== -1) {
          updatedStudents[idx] = { 
            ...student, 
            gradeLevel: targetGL as GradeLevel,
            sectionId: bestSection.id, 
            enrollmentStatus: 'ENROLLED' 
          };
          currentCounts[bestSection.id]++;
          assignedCount++;
        }
      }
    }

    if (assignedCount > 0) {
      try {
        await db.saveStudents(updatedStudents);
        setStudents(updatedStudents);
        alert(`Successfully sectioned ${assignedCount} students. ${unassignedStudents.length - assignedCount} remained unassigned.`);
      } catch (error) {
        console.error('Failed to save students:', error);
        alert('Failed to save changes.');
      }
    } else {
      alert('No available slots found for the target grade levels.');
    }
  };

  const handleSave = async () => {
    if (!formData.firstName || !formData.lastName || !formData.lrn) return alert('Basic info required');

    const newStudent: Student = {
      id: (formData.id || Date.now().toString()) as string,
      firstName: formData.firstName as string,
      lastName: formData.lastName as string,
      lrn: formData.lrn as string,
      gender: formData.gender as 'Male' | 'Female',
      gradeLevel: formData.gradeLevel as GradeLevel,
      schoolYear: formData.schoolYear || schoolYear,
      sectionId: formData.sectionId || null,
      enrolledAt: new Date().toISOString(),
      generalAverage: formData.generalAverage ? Number(formData.generalAverage) : null,
      actionTaken: formData.actionTaken || null,
      // If a section is assigned, the student is ENROLLED; otherwise DRAFT
      enrollmentStatus: formData.sectionId ? 'ENROLLED' : 'DRAFT',
    };

    // Update local state optimistically
    const updated = formData.id
      ? students.map(s => s.id === formData.id ? newStudent : s)
      : [...students, newStudent];
    setStudents(updated);

    try {
      // Only save the single changed/new student — never the whole array
      await db.saveStudents([newStudent]);
      setIsModalOpen(false);
    } catch (error) {
      console.error('Failed to save student:', error);
      alert('Failed to save student. Please try again.');
    }
  };

  const deleteStudent = async (id: string) => {
    if (!confirm('Withdraw student enrollment?')) return;
    
    try {
      await db.deleteStudent(id);
      setStudents(prev => prev.filter(s => s.id !== id));
    } catch (error) {
      console.error('Failed to delete student:', error);
      alert('Failed to delete student. Please try again.');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const fetchImportCandidates = async () => {
    if (!sourceSY) return alert('Enter source school year');
    try {
      const data = await db.getStudents(sourceSY);
      // Filter for students with an action/appraisal who are NOT already in current students list (by LRN)
      const candidates = data.filter(s => 
        (s.actionTaken || s.kinderAppraisal) &&
        !students.some(curr => curr.lrn === s.lrn)
      );
      setImportCandidates(candidates);
      setSelectedCandidates(candidates.map(p => p.id));
    } catch (error) {
      console.error('Failed to fetch candidates:', error);
      alert('Error fetching records from ' + sourceSY);
    }
  };

  const processImport = async () => {
    if (selectedCandidates.length === 0) return;
    setImporting(true);
    try {
      const studentsToImport = importCandidates.filter(c => selectedCandidates.includes(c.id));
      const newEnrollments: Student[] = studentsToImport.map(s => {
        const isPromoted = s.kinderAppraisal === 'GRADE ONE READY' || 
                           (s.actionTaken && (
                             s.actionTaken.toUpperCase().includes('PROMOTED') || 
                             s.actionTaken.toUpperCase().includes('CONDITIONAL')
                           ));
        
        return {
          ...s,
          id: `stu-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          schoolYear: schoolYear, // current SY
          gradeLevel: isPromoted ? getNextGradeLevel(s.gradeLevel) : s.gradeLevel,
          sectionId: null, // clear section
          enrolledAt: new Date().toISOString(),
          generalAverage: null, // reset for new year
          actionTaken: null,
          kinderAppraisal: null,
          previousSection: s.sectionId ? (sections.find(sec => sec.id === s.sectionId)?.name || '') : s.previousSection
        };
      });

      const updated = [...students, ...newEnrollments];
      setStudents(updated);
      await db.saveStudents(updated);
      setIsImportModalOpen(false);
      alert(`Successfully imported ${newEnrollments.length} students!`);
    } catch (error) {
      console.error('Import failed:', error);
      alert('Failed to import students.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 no-print bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 flex-1">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            </span>
            <input
              type="text"
              placeholder="Search Name or LRN..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-sm font-semibold"
            />
          </div>
          <select
            value={filterGrade}
            onChange={e => setFilterGrade(e.target.value)}
            className="bg-gray-50 border border-gray-100 rounded-xl px-4 py-2.5 outline-none focus:ring-2 focus:ring-blue-500 text-sm font-bold"
          >
            <option value="ALL">All Grades</option>
            {Object.values(GradeLevel).map(gl => <option key={gl} value={gl}>{gl}</option>)}
          </select>
          <select
            value={filterSection}
            onChange={e => setFilterSection(e.target.value)}
            className="bg-gray-50 border border-gray-100 rounded-xl px-4 py-2.5 outline-none focus:ring-2 focus:ring-blue-500 text-sm font-bold"
          >
            <option value="ALL">All Sections</option>
            <option value="UNASSIGNED">❌ Unassigned</option>
            {sections.filter(sec => filterGrade === 'ALL' || sec.gradeLevel === filterGrade).map(sec => (
              <option key={sec.id} value={sec.id}>📖 {sec.name}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            className="bg-gray-50 border border-gray-100 rounded-xl px-4 py-2.5 outline-none focus:ring-2 focus:ring-blue-500 text-sm font-bold"
          >
            <option value="ALL">All Status</option>
            <option value="ENROLLED">✅ Enrolled</option>
            <option value="DRAFT">📝 Draft/Staging</option>
            <option value="RETAINED">⚠️ Retained</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handlePrint}
            className="bg-gray-900 text-white px-4 py-2.5 rounded-xl font-bold text-[10px] uppercase tracking-widest flex items-center space-x-2 hover:bg-black transition-all active:scale-95"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
            <span>Print List</span>
          </button>
          <button
            onClick={runAutoSectioning}
            className="bg-emerald-600 text-white px-4 py-2.5 rounded-xl font-bold text-[10px] uppercase tracking-widest flex items-center space-x-2 hover:bg-emerald-700 transition-all active:scale-95"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
            <span>Auto-Section</span>
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="bg-blue-600 text-white px-4 py-2.5 rounded-xl font-bold text-[10px] uppercase tracking-widest flex items-center space-x-2 hover:bg-blue-700 transition-all active:scale-95"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
            <span>Manual Enroll</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden print:shadow-none print:border-none print:rounded-none">
        {/* Print Header */}
        <div className="hidden print:block text-center mb-10">
          <p className="text-[10px] uppercase font-medium text-gray-500">Republic of the Philippines</p>
          <p className="text-sm font-bold uppercase tracking-widest text-gray-900">Department of Education</p>
          <h1 className="text-xl font-black mt-4 uppercase">Enrollment Master Registry</h1>
          <p className="text-xs font-bold text-gray-600">SY {schoolYear} • Official Student List</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left print:border print:border-black">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 print:bg-gray-100 print:text-black print:border-black">
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">LRN</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Student Name</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Grade</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Section / Shift</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Prev. Section</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Status</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Gen. Ave.</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Action Taken</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider text-right no-print">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 print:divide-black">
              {filteredStudents.map(student => {
                const section = sections.find(s => s.id === student.sectionId);
                return (
                  <tr key={student.id} className="hover:bg-gray-50 transition-colors print:break-inside-avoid">
                    <td className="px-6 py-4 text-sm font-medium text-gray-500 print:text-black print:border-r print:border-black">{student.lrn}</td>
                    <td className="px-6 py-4 print:border-r print:border-black">
                      <div className="text-sm font-bold text-gray-700 print:text-black">{student.lastName}, {student.firstName}</div>
                      <div className="text-[10px] text-gray-400 uppercase font-semibold no-print">{student.gender}</div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600 print:text-black print:border-r print:border-black">{student.gradeLevel}</td>
                    <td className="px-6 py-4 text-sm print:border-r print:border-black">
                      {section ? (
                        <div>
                          <span className="font-semibold text-blue-600 print:text-black">{section.name}</span>
                          <span className="ml-2 text-xs text-gray-400 no-print">({section.shift})</span>
                        </div>
                      ) : (
                        <span className="text-rose-500 font-black italic text-[10px] uppercase tracking-widest bg-rose-50 px-2 py-1 rounded-md print:text-black">Unassigned</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-xs font-bold text-gray-500 print:text-black print:border-r print:border-black italic uppercase">
                      {student.previousSection || '-'}
                    </td>
                    <td className="px-6 py-4 print:border-r print:border-black">
                      <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest border ${student.sectionId ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-amber-50 text-amber-700 border-amber-100'} print:p-0 print:text-black`}>
                        {student.sectionId ? 'Sectioned' : 'Pending'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm font-bold text-gray-600 print:text-black print:border-r print:border-black text-center">
                      {student.generalAverage !== null && student.generalAverage !== undefined ? student.generalAverage : '-'}
                    </td>
                    <td className="px-6 py-4 text-[10px] font-black text-gray-600 print:text-black print:border-r print:border-black uppercase tracking-widest">
                      {student.actionTaken?.includes('RETAINED') ? (
                        <span className="text-rose-600 bg-rose-50 px-2 py-1 rounded-md border border-rose-100">{student.actionTaken}</span>
                      ) : student.actionTaken || '-'}
                    </td>
                    <td className="px-6 py-4 text-right space-x-2 no-print">
                      <button onClick={() => { setFormData(student); setIsModalOpen(true); }} className="text-blue-500 hover:text-blue-700">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                      </button>
                      <button onClick={() => deleteStudent(student.id)} className="text-red-500 hover:text-red-700">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredStudents.length === 0 && <div className="py-20 text-center text-gray-400">No students enrolled.</div>}
        </div>

        {/* Print Signatories */}
        <div className="hidden print:grid grid-cols-2 gap-20 mt-16 px-4">
          <div className="text-center">
            <div className="border-b border-black h-8 mb-2"></div>
            <p className="text-[10px] font-black uppercase">Prepared By: School Registrar</p>
          </div>
          <div className="text-center">
            <div className="border-b border-black h-8 mb-2"></div>
            <p className="text-[10px] font-black uppercase">Noted By: School Principal</p>
          </div>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl animate-in zoom-in-95 duration-300">
            <h3 className="text-xl sm:text-2xl font-black text-gray-900 mb-6 sm:mb-8">{formData.id ? 'Edit Student' : 'New Enrollment'}</h3>
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-500 uppercase">LRN (12 digits)</label>
                <input
                  type="text"
                  value={formData.lrn}
                  onChange={e => setFormData({ ...formData, lrn: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
                  placeholder="e.g., 102938475621"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">First Name</label>
                  <input
                    type="text"
                    value={formData.firstName}
                    onChange={e => setFormData({ ...formData, firstName: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Last Name</label>
                  <input
                    type="text"
                    value={formData.lastName}
                    onChange={e => setFormData({ ...formData, lastName: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Gender</label>
                  <select
                    value={formData.gender}
                    onChange={e => setFormData({ ...formData, gender: e.target.value as 'Male' | 'Female' })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all appearance-none text-sm"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Grade Level</label>
                  <select
                    value={formData.gradeLevel}
                    onChange={e => setFormData({ ...formData, gradeLevel: e.target.value as GradeLevel })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all appearance-none text-sm"
                  >
                    {Object.values(GradeLevel).map(gl => (
                      <option key={gl} value={gl}>{gl}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">General Average</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.generalAverage || ''}
                    onChange={e => setFormData({ ...formData, generalAverage: e.target.value ? parseFloat(e.target.value) : null })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
                    placeholder="e.g. 85.5"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Action Taken</label>
                  <select
                    value={formData.actionTaken || ''}
                    onChange={e => setFormData({ ...formData, actionTaken: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all appearance-none text-sm"
                  >
                    <option value="">-- Select Action --</option>
                    <option value="PROMOTED">PROMOTED</option>
                    <option value="CONDITIONAL">CONDITIONAL</option>
                    <option value="RETAINED">RETAINED</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-500 uppercase">Manual Section Assignment</label>
                <select
                  value={formData.sectionId || ''}
                  onChange={e => setFormData({ ...formData, sectionId: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all appearance-none text-sm"
                >
                  <option value="">-- Let System Assign --</option>
                  {sections.filter(s => s.gradeLevel === formData.gradeLevel).map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.shift})</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-8 flex justify-end space-x-3">
              <button
                onClick={() => setIsModalOpen(false)}
                className="px-6 py-4 text-gray-500 font-bold hover:bg-gray-50 rounded-2xl transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="bg-blue-600 text-white px-8 py-4 rounded-2xl font-black shadow-xl shadow-blue-500/20 hover:bg-blue-700 active:scale-95 transition-all"
              >
                Enroll Student
              </button>
            </div>
          </div>
        </div>
      )}

      {isImportModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-[2.5rem] max-w-2xl w-full p-8 shadow-2xl animate-in zoom-in-95 duration-300">
            <h3 className="text-2xl font-black text-gray-900 mb-2 uppercase italic">Import Promoted Students</h3>
            <p className="text-gray-400 text-xs font-bold mb-8 tracking-widest uppercase">Pull records from previous SF5 reports</p>
            
            <div className="flex gap-3 mb-8">
              <input
                type="text"
                placeholder="Source SY (e.g. 2023-2024)"
                value={sourceSY}
                onChange={e => setSourceSY(e.target.value)}
                className="flex-1 bg-gray-50 border-2 border-gray-100 rounded-2xl px-5 py-4 font-bold outline-none focus:border-purple-500 transition-all"
              />
              <button
                onClick={fetchImportCandidates}
                className="bg-purple-600 text-white px-8 py-4 rounded-2xl font-black uppercase tracking-widest shadow-xl shadow-purple-500/20 hover:bg-purple-700 active:scale-95 transition-all"
              >
                Scan Records
              </button>
            </div>

            {importCandidates.length > 0 && (
              <div className="space-y-4">
                <div className="flex justify-between items-center px-2">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                    Found {importCandidates.length} Promoted Students
                  </p>
                  <button 
                    onClick={() => setSelectedCandidates(selectedCandidates.length === importCandidates.length ? [] : importCandidates.map(c => c.id))}
                    className="text-[10px] font-black text-purple-600 uppercase tracking-widest hover:underline"
                  >
                    {selectedCandidates.length === importCandidates.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>
                <div className="max-h-64 overflow-y-auto border-2 border-gray-50 rounded-2xl divide-y divide-gray-50">
                  {importCandidates.map(c => (
                    <div key={c.id} className="p-4 flex items-center gap-4 hover:bg-gray-50 transition-colors">
                      <input
                        type="checkbox"
                        checked={selectedCandidates.includes(c.id)}
                        onChange={() => {
                          setSelectedCandidates(prev => 
                            prev.includes(c.id) ? prev.filter(id => id !== c.id) : [...prev, c.id]
                          );
                        }}
                        className="w-5 h-5 rounded-lg accent-purple-600"
                      />
                      <div className="flex-1">
                        <p className="font-bold text-gray-700">{c.lastName}, {c.firstName}</p>
                        <p className="text-[10px] text-gray-400 font-bold uppercase">{c.lrn} • {c.gradeLevel} → {getNextGradeLevel(c.gradeLevel)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {importCandidates.length === 0 && sourceSY && (
              <div className="py-12 text-center">
                <p className="text-gray-300 font-black uppercase tracking-widest text-xs italic">No eligible records found or already enrolled.</p>
              </div>
            )}

            <div className="mt-10 flex justify-end space-x-3">
              <button
                onClick={() => setIsImportModalOpen(false)}
                className="px-8 py-4 text-gray-500 font-black uppercase tracking-widest hover:bg-gray-50 rounded-2xl transition-all"
              >
                Cancel
              </button>
              <button
                onClick={processImport}
                disabled={selectedCandidates.length === 0 || importing}
                className="bg-blue-600 text-white px-10 py-4 rounded-2xl font-black uppercase tracking-widest shadow-xl shadow-blue-500/20 hover:bg-blue-700 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {importing ? 'Importing...' : `Import ${selectedCandidates.length} Students`}
              </button>
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { size: landscape; margin: 0.5in; }
          body { background: white !important; -webkit-print-color-adjust: exact; }
          .no-print { display: none !important; }
          table { width: 100% !important; border: 1px solid black !important; border-collapse: collapse !important; }
          th, td { border: 1px solid black !important; color: black !important; }
          div, p, h1, h2, span { color: black !important; }
        }
      `}} />
    </div>
  );
};

export default StudentsPage;
