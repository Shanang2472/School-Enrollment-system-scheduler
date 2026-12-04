import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db';
import { Student, Section, GradeLevel, SF1_INDICATORS, computeAgeAsOfFirstFridayJune, countMaxConsecutiveAbsences, getDefaultSF2SchoolDays } from '../types';
import DataTable, { DataTableColumn } from '../components/DataTable';
import { EnterpriseModal, KpiStrip, StatusBadge } from '../components/EnterpriseUI';

interface StudentsPageProps {
  schoolYear: string;
}

const emptyFamily = {
  fatherName: '',
  fatherContact: '',
  motherName: '',
  motherContact: '',
  guardianName: '',
  guardianRelationship: '',
  guardianContact: '',
  guardianAddress: '',
  emergencyContactName: '',
  emergencyContactNumber: '',
  emergencyRelationship: '',
};

const defaultForm = (): Partial<Student> => ({
  firstName: '',
  middleName: '',
  lastName: '',
  nameExtension: '',
  lrn: '',
  gender: 'Male',
  dateOfBirth: '',
  placeOfBirth: '',
  citizenship: 'Filipino',
  address: '',
  addressStreet: '',
  addressBarangay: '',
  addressCity: '',
  addressProvince: '',
  motherTongue: '',
  ipGroup: '',
  religion: '',
  sf1Remarks: '',
  contactNumber: '',
  email: '',
  previousSchool: '',
  previousGrade: '',
  gradeLevel: GradeLevel.G1,
  kinderInterpretation: '',
  kinderAppraisal: '',
  enrollmentStatus: 'ENROLLED',
});

const StudentsPage: React.FC<StudentsPageProps> = ({ schoolYear }) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [sf2SummaryMap, setSf2SummaryMap] = useState<Record<string, { absent: number; tardy: number; maxConsec: number }>>({});
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState<Partial<Student>>(defaultForm());
  const [familyData, setFamilyData] = useState<any>(emptyFamily);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterGrade, setFilterGrade] = useState<string>('ALL');
  const [filterSection, setFilterSection] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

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

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const now = new Date();
        const curMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const defaultDays = getDefaultSF2SchoolDays(curMonthKey);
        const [studentsData, sectionsData, sf2Data] = await Promise.all([
          db.getStudents(schoolYear),
          db.getSections(schoolYear),
          db.getSF2Summary(schoolYear, curMonthKey),
        ]);
        setStudents(studentsData);
        setSections(sectionsData);

        const attMap: Record<string, { absent: number; tardy: number; maxConsec: number }> = {};
        (sf2Data || []).forEach((rec: any) => {
          const days = Array.isArray(rec.schoolDays) && rec.schoolDays.length > 0 ? rec.schoolDays : defaultDays;
          const codes = rec.dailyCodes || {};
          let absent = 0;
          let tardy = 0;
          days.forEach((d: any) => {
            if (codes[d.date] === 'A') absent++;
            else if (codes[d.date] === 'TL' || codes[d.date] === 'TC') tardy++;
          });
          attMap[rec.studentId] = {
            absent,
            tardy,
            maxConsec: countMaxConsecutiveAbsences(codes, days),
          };
        });
        setSf2SummaryMap(attMap);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [schoolYear]);

  const filteredStudents = useMemo(() => {
    return students.filter(s => {
      const matchesGrade = filterGrade === 'ALL' || s.gradeLevel === filterGrade;
      const matchesSection =
        filterSection === 'ALL' ||
        (filterSection === 'UNASSIGNED' ? !s.sectionId : s.sectionId === filterSection);

      const matchesStatus =
        filterStatus === 'ALL' ||
        (filterStatus === 'ENROLLED' && s.enrollmentStatus === 'ENROLLED') ||
        (filterStatus === 'DRAFT' && s.enrollmentStatus === 'DRAFT') ||
        (filterStatus === 'RETAINED' && s.actionTaken?.toUpperCase().includes('RETAINED')) ||
        (filterStatus === 'WITHDRAWN' && (s.enrollmentStatus as string) === 'WITHDRAWN');

      return matchesGrade && matchesSection && matchesStatus;
    });
  }, [students, filterGrade, filterSection, filterStatus]);

  const kpi = useMemo(() => {
    const enrolled = students.filter(s => s.enrollmentStatus === 'ENROLLED').length;
    const drafts = students.filter(s => s.enrollmentStatus === 'DRAFT').length;
    const retained = students.filter(s => s.actionTaken?.toUpperCase().includes('RETAINED')).length;
    const male = students.filter(s => s.gender === 'Male').length;
    const female = students.filter(s => s.gender === 'Female').length;
    return { total: students.length, enrolled, drafts, retained, male, female };
  }, [students]);

  const runAutoSectioning = async (targetList?: Student[]) => {
    const unassignedStudents = targetList
      ? targetList.filter(s => !s.sectionId)
      : students.filter(s => s.enrollmentStatus === 'DRAFT' && !s.sectionId);

    if (unassignedStudents.length === 0) {
      alert('No unassigned students found.');
      return;
    }

    if (!confirm(`Automatically assign ${unassignedStudents.length} unassigned student(s) based on grade level and capacity?`)) return;

    const [latestSections, latestStudents] = await Promise.all([
      db.getSections(schoolYear),
      db.getStudents(schoolYear),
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

    let assignedCount = 0;
    const updatedStudents = [...students];

    for (const student of unassignedStudents) {
      const targetGL = student.gradeLevel as string;
      const availableSections =
        sectionsByGrade[targetGL]?.filter(s => currentCounts[s.id] < s.capacity) || [];

      if (availableSections.length > 0) {
        const bestSection = availableSections.sort((a, b) => currentCounts[a.id] - currentCounts[b.id])[0];
        const idx = updatedStudents.findIndex(s => s.id === student.id);
        if (idx !== -1) {
          updatedStudents[idx] = {
            ...student,
            gradeLevel: targetGL as GradeLevel,
            sectionId: bestSection.id,
            enrollmentStatus: 'ENROLLED',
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
        setSelectedIds([]);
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
    if (!formData.firstName || !formData.lastName || !formData.lrn) {
      return alert('LRN, First Name, and Last Name are required.');
    }

    const newStudent: Student = {
      id: (formData.id || Date.now().toString()) as string,
      firstName: formData.firstName as string,
      middleName: formData.middleName || null,
      lastName: formData.lastName as string,
      nameExtension: formData.nameExtension || null,
      lrn: formData.lrn as string,
      gender: formData.gender as 'Male' | 'Female',
      dateOfBirth: formData.dateOfBirth || null,
      placeOfBirth: formData.placeOfBirth || null,
      citizenship: formData.citizenship || null,
      address:
        formData.address ||
        [formData.addressStreet, formData.addressBarangay, formData.addressCity, formData.addressProvince]
          .filter(Boolean)
          .join(', ') ||
        null,
      addressStreet: formData.addressStreet || null,
      addressBarangay: formData.addressBarangay || null,
      addressCity: formData.addressCity || null,
      addressProvince: formData.addressProvince || null,
      motherTongue: formData.motherTongue || null,
      ipGroup: formData.ipGroup || null,
      religion: formData.religion || null,
      sf1Remarks: formData.sf1Remarks || null,
      contactNumber: formData.contactNumber || null,
      email: formData.email || null,
      previousSchool: formData.previousSchool || null,
      previousGrade: formData.previousGrade || null,
      gradeLevel: formData.gradeLevel as GradeLevel,
      schoolYear: formData.schoolYear || schoolYear,
      sectionId: formData.sectionId || null,
      enrolledAt: formData.enrolledAt || new Date().toISOString(),
      generalAverage: formData.generalAverage ? Number(formData.generalAverage) : null,
      actionTaken: formData.actionTaken || null,
      enrollmentStatus:
        formData.enrollmentStatus === 'WITHDRAWN'
          ? 'WITHDRAWN'
          : formData.sectionId
            ? 'ENROLLED'
            : 'DRAFT',
    };

    const updated = formData.id
      ? students.map(s => (s.id === formData.id ? newStudent : s))
      : [...students, newStudent];
    setStudents(updated);

    try {
      const saved = await db.saveStudents([newStudent]);
      const savedId = saved[0]?.id || newStudent.id;
      await db.saveStudentFamily({ studentId: savedId, ...familyData });
      setStudents(current =>
        formData.id
          ? current.map(s => (s.id === formData.id ? { ...saved[0], id: savedId } : s))
          : current.map(s => (s.id === newStudent.id ? { ...saved[0], id: savedId } : s))
      );
      setIsModalOpen(false);
    } catch (error) {
      console.error('Failed to save student:', error);
      alert('Failed to save student. Please try again.');
    }
  };

  const deleteStudent = async (id: string) => {
    if (!confirm('Record this student as withdrawn instead of permanently deleting the record?')) return;
    const reason = prompt('Withdrawal reason:', 'Student withdrew');
    if (!reason) return;

    try {
      await db.recordStudentWithdrawal({
        studentId: id,
        withdrawalDate: new Date().toISOString().slice(0, 10),
        reason,
        remarks: '',
      });
      setStudents(prev => prev.map(s => (s.id === id ? { ...s, enrollmentStatus: 'WITHDRAWN' as any } : s)));
    } catch (error) {
      console.error('Failed to withdraw student:', error);
      alert('Failed to record withdrawal. Please try again.');
    }
  };

  const openStudentProfile = async (student: Student) => {
    setFormData(student);
    setFamilyData(emptyFamily);
    try {
      const services = await db.getStudentServices(student.id);
      if (services?.family) setFamilyData({ ...emptyFamily, ...services.family });
    } catch (error) {
      console.error('Failed to load student services:', error);
    }
    setIsModalOpen(true);
  };

  const fetchImportCandidates = async () => {
    if (!sourceSY) return alert('Enter source school year');
    try {
      const data = await db.getStudents(sourceSY);
      const candidates = data.filter(
        s => (s.actionTaken || s.kinderAppraisal) && !students.some(curr => curr.lrn === s.lrn)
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
        const isPromoted =
          s.kinderAppraisal === 'GRADE ONE READY' ||
          (s.actionTaken &&
            (s.actionTaken.toUpperCase().includes('PROMOTED') ||
              s.actionTaken.toUpperCase().includes('CONDITIONAL')));

        return {
          ...s,
          id: `stu-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          schoolYear,
          gradeLevel: isPromoted ? getNextGradeLevel(s.gradeLevel) : s.gradeLevel,
          sectionId: null,
          enrolledAt: new Date().toISOString(),
          generalAverage: null,
          actionTaken: null,
          kinderAppraisal: null,
          enrollmentStatus: 'DRAFT',
          previousSection: s.sectionId
            ? sections.find(sec => sec.id === s.sectionId)?.name || ''
            : s.previousSection,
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

  const columns: DataTableColumn<Student>[] = [
    {
      id: 'lrn',
      header: 'LRN',
      sortValue: s => s.lrn,
      cell: s => <span className="font-mono text-[11px] font-semibold text-slate-600 tabular-nums">{s.lrn}</span>,
    },
    {
      id: 'name',
      header: 'Learner Name',
      sortValue: s => `${s.lastName}, ${s.firstName}`,
      csvValue: s => `${s.lastName}, ${s.firstName}${s.middleName ? ' ' + s.middleName : ''}`,
      cell: s => (
        <div className="min-w-0">
          <div className="font-semibold text-slate-900 uppercase">
            {s.lastName}, {s.firstName} {s.middleName ? s.middleName.charAt(0) + '.' : ''}
          </div>
          {s.contactNumber && (
            <div className="text-[10px] text-slate-400 tabular-nums no-print">{s.contactNumber}</div>
          )}
        </div>
      ),
    },
    {
      id: 'gender',
      header: 'Sex',
      align: 'center',
      sortValue: s => s.gender,
      cell: s => (
        <StatusBadge tone={s.gender === 'Male' ? 'blue' : 'red'}>
          {s.gender === 'Male' ? 'M' : 'F'}
        </StatusBadge>
      ),
    },
    {
      id: 'gradeLevel',
      header: 'Grade',
      sortValue: s => s.gradeLevel,
      cell: s => <span className="font-medium text-slate-700 whitespace-nowrap">{s.gradeLevel}</span>,
    },
    {
      id: 'section',
      header: 'Section / Shift',
      sortValue: s => sections.find(sec => sec.id === s.sectionId)?.name || 'ZZZ',
      csvValue: s => {
        const sec = sections.find(x => x.id === s.sectionId);
        return sec ? `${sec.name} (${sec.shift})` : 'Unassigned';
      },
      cell: s => {
        const sec = sections.find(x => x.id === s.sectionId);
        return sec ? (
          <div className="whitespace-nowrap">
            <span className="font-semibold text-blue-700">{sec.name}</span>
            <span className="ml-1.5 text-[10px] text-slate-400">({sec.shift})</span>
          </div>
        ) : (
          <StatusBadge tone="red">Unassigned</StatusBadge>
        );
      },
    },
    {
      id: 'previousSection',
      header: 'Prev. Section',
      defaultHidden: false,
      sortValue: s => s.previousSection || '',
      cell: s => <span className="text-[11px] text-slate-500 uppercase">{s.previousSection || '—'}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      align: 'center',
      sortValue: s => (s.sectionId ? 'Sectioned' : s.enrollmentStatus || 'Pending'),
      cell: s => {
        if ((s.enrollmentStatus as string) === 'WITHDRAWN') {
          return <StatusBadge tone="gray" dot>Withdrawn</StatusBadge>;
        }
        return s.sectionId ? (
          <StatusBadge tone="green" dot>Sectioned</StatusBadge>
        ) : (
          <StatusBadge tone="amber" dot>Pending</StatusBadge>
        );
      },
    },
    {
      id: 'generalAverage',
      header: 'Gen. Ave.',
      align: 'center',
      sortValue: s => s.generalAverage ?? -1,
      cell: s => (
        <span className="tabular-nums font-semibold text-slate-700">
          {s.generalAverage !== null && s.generalAverage !== undefined ? s.generalAverage : '—'}
        </span>
      ),
    },
    {
      id: 'ageJun',
      header: 'Age (Jun)',
      defaultHidden: true,
      align: 'center',
      sortValue: s => {
        const age = computeAgeAsOfFirstFridayJune(s.dateOfBirth, s.schoolYear || schoolYear);
        return typeof age === 'number' ? age : -1;
      },
      cell: s => {
        const age = computeAgeAsOfFirstFridayJune(s.dateOfBirth, s.schoolYear || schoolYear);
        return <span className="tabular-nums text-slate-700">{age === '' ? '—' : age}</span>;
      },
    },
    {
      id: 'motherTongue',
      header: 'Mother Tongue',
      defaultHidden: true,
      sortValue: s => s.motherTongue || '',
      cell: s => <span className="text-xs text-slate-600">{s.motherTongue || '—'}</span>,
    },
    {
      id: 'sf1Remarks',
      header: 'SF1 Remark',
      sortValue: s => s.sf1Remarks || '',
      cell: s => {
        if (!s.sf1Remarks) return <span className="text-slate-400">—</span>;
        const code = s.sf1Remarks.split(/[\s:-]/)[0]?.toUpperCase();
        const isAlert = code === 'DRP' || code === 'T/O' || code === 'LE';
        return (
          <span title={s.sf1Remarks}>
            <StatusBadge tone={isAlert ? 'amber' : 'blue'}>
              {s.sf1Remarks.length > 22 ? `${s.sf1Remarks.slice(0, 22)}…` : s.sf1Remarks}
            </StatusBadge>
          </span>
        );
      },
    },
    {
      id: 'sf2Attendance',
      header: 'SF2 (Month)',
      defaultHidden: true,
      align: 'center',
      sortValue: s => sf2SummaryMap[s.id]?.absent ?? -1,
      cell: s => {
        const m = sf2SummaryMap[s.id];
        if (!m) return <span className="text-slate-400">—</span>;
        return (
          <div className="inline-flex items-center gap-1 text-[11px] tabular-nums">
            <span className={m.absent > 0 ? 'font-bold text-rose-700' : 'text-slate-500'}>{m.absent}A</span>
            <span className="text-slate-300">/</span>
            <span className={m.tardy > 0 ? 'font-semibold text-amber-700' : 'text-slate-500'}>{m.tardy}T</span>
            {m.maxConsec >= 5 && (
              <StatusBadge tone="red">5d!</StatusBadge>
            )}
          </div>
        );
      },
    },
    {
      id: 'actionTaken',
      header: 'Action Taken',
      sortValue: s => s.actionTaken || '',
      cell: s => {
        if (!s.actionTaken) return <span className="text-slate-400">—</span>;
        const isRetained = s.actionTaken.toUpperCase().includes('RETAINED');
        return <StatusBadge tone={isRetained ? 'red' : 'indigo'}>{s.actionTaken}</StatusBadge>;
      },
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
        <div className="flex items-center justify-end gap-1">
          <button
            onClick={() => openStudentProfile(s)}
            className="px-2 py-1 rounded text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
          >
            Edit
          </button>
          <button
            onClick={() => deleteStudent(s.id)}
            className="px-2 py-1 rounded text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
          >
            Withdraw
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <KpiStrip
        items={[
          { label: 'Total Records', value: kpi.total, sub: `SY ${schoolYear}`, tone: 'neutral' },
          { label: 'Enrolled', value: kpi.enrolled, sub: `${kpi.male}M · ${kpi.female}F`, tone: 'emerald' },
          { label: 'Pending Drafts', value: kpi.drafts, sub: 'Awaiting section', tone: kpi.drafts > 0 ? 'amber' : 'emerald' },
          { label: 'Retained', value: kpi.retained, sub: 'Needs review', tone: kpi.retained > 0 ? 'rose' : 'neutral' },
        ]}
      />

      {/* Print Header */}
      <div className="hidden print:block text-center mb-6">
        <p className="text-[10px] uppercase font-medium text-gray-500">Republic of the Philippines</p>
        <p className="text-sm font-bold uppercase tracking-widest text-gray-900">Department of Education</p>
        <h1 className="text-xl font-black mt-2 uppercase">Enrollment Master Registry</h1>
        <p className="text-xs font-bold text-gray-600">SY {schoolYear} • Official Student List</p>
      </div>

      {loading ? (
        <div className="enterprise-panel p-12 text-center text-xs text-slate-400">Loading student registry…</div>
      ) : (
        <DataTable
          title="Enrollment Master List"
          subtitle="Searchable, sortable learner registry with multi-row auto-sectioning"
          data={filteredStudents}
          columns={columns}
          getRowId={s => s.id}
          selectable
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          searchPlaceholder="Search learner name or LRN..."
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchFilter={(s, q) =>
            `${s.firstName} ${s.lastName} ${s.middleName || ''}`.toLowerCase().includes(q) ||
            s.lrn.toLowerCase().includes(q) ||
            (s.previousSection || '').toLowerCase().includes(q)
          }
          toolbarLeft={
            <>
              <select value={filterGrade} onChange={e => setFilterGrade(e.target.value)} className="enterprise-select">
                <option value="ALL">All Grades</option>
                {Object.values(GradeLevel).map(gl => (
                  <option key={gl} value={gl}>{gl}</option>
                ))}
              </select>
              <select value={filterSection} onChange={e => setFilterSection(e.target.value)} className="enterprise-select">
                <option value="ALL">All Sections</option>
                <option value="UNASSIGNED">Unassigned</option>
                {sections
                  .filter(sec => filterGrade === 'ALL' || sec.gradeLevel === filterGrade)
                  .map(sec => (
                    <option key={sec.id} value={sec.id}>{sec.name}</option>
                  ))}
              </select>
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="enterprise-select">
                <option value="ALL">All Status</option>
                <option value="ENROLLED">Enrolled</option>
                <option value="DRAFT">Draft / Staging</option>
                <option value="RETAINED">Retained</option>
                <option value="WITHDRAWN">Withdrawn</option>
              </select>
            </>
          }
          toolbarRight={
            <>
              <button onClick={() => window.print()} className="btn-ghost">Print</button>
              <button onClick={() => setIsImportModalOpen(true)} className="btn-ghost">Import Prev SY</button>
              <button onClick={() => runAutoSectioning()} className="btn-success">Auto-Section</button>
              <button
                onClick={() => {
                  setFormData(defaultForm());
                  setFamilyData(emptyFamily);
                  setIsModalOpen(true);
                }}
                className="btn-primary"
              >
                + Manual Enroll
              </button>
            </>
          }
          bulkActions={(rows) => (
            <button onClick={() => runAutoSectioning(rows)} className="btn-success py-1 px-2.5 text-[11px]">
              Auto-Section Selected ({rows.filter(r => !r.sectionId).length} unassigned)
            </button>
          )}
          onResetFilters={() => {
            setSearchQuery('');
            setFilterGrade('ALL');
            setFilterSection('ALL');
            setFilterStatus('ALL');
          }}
          csvFilename={`Students_Master_${schoolYear}.csv`}
          defaultSort={{ id: 'name', dir: 'asc' }}
        />
      )}

      {/* Print Signatories */}
      <div className="hidden print:grid grid-cols-2 gap-20 mt-12 px-4">
        <div className="text-center">
          <div className="border-b border-black h-8 mb-2" />
          <p className="text-[10px] font-black uppercase">Prepared By: School Registrar</p>
        </div>
        <div className="text-center">
          <div className="border-b border-black h-8 mb-2" />
          <p className="text-[10px] font-black uppercase">Noted By: School Principal</p>
        </div>
      </div>

      {/* Add / Edit Student Modal */}
      <EnterpriseModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={formData.id ? 'Edit Learner Record' : 'Manual Learner Enrollment'}
        subtitle={`SY ${formData.schoolYear || schoolYear}`}
        size="xl"
        footer={
          <>
            <button onClick={() => setIsModalOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={handleSave} className="btn-primary">
              {formData.id ? 'Save Changes' : 'Enroll Student'}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 border-b border-slate-200 pb-1 mb-3">
              Identity &amp; Placement
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="enterprise-label">LRN (12 digits) *</label>
                <input
                  type="text"
                  value={formData.lrn || ''}
                  onChange={e => setFormData({ ...formData, lrn: e.target.value })}
                  className="enterprise-input font-mono"
                  placeholder="102938475621"
                />
              </div>
              <div>
                <label className="enterprise-label">Grade Level</label>
                <select
                  value={formData.gradeLevel}
                  onChange={e => setFormData({ ...formData, gradeLevel: e.target.value as GradeLevel })}
                  className="enterprise-input"
                >
                  {Object.values(GradeLevel).map(gl => <option key={gl} value={gl}>{gl}</option>)}
                </select>
              </div>
              <div>
                <label className="enterprise-label">Section Assignment</label>
                <select
                  value={formData.sectionId || ''}
                  onChange={e => setFormData({ ...formData, sectionId: e.target.value })}
                  className="enterprise-input"
                >
                  <option value="">-- Unassigned (Draft) --</option>
                  {sections.filter(s => s.gradeLevel === formData.gradeLevel).map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.shift})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="enterprise-label">First Name *</label>
                <input
                  type="text"
                  value={formData.firstName || ''}
                  onChange={e => setFormData({ ...formData, firstName: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Middle Name</label>
                <input
                  type="text"
                  value={formData.middleName || ''}
                  onChange={e => setFormData({ ...formData, middleName: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Last Name *</label>
                <input
                  type="text"
                  value={formData.lastName || ''}
                  onChange={e => setFormData({ ...formData, lastName: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Extension</label>
                <input
                  type="text"
                  value={formData.nameExtension || ''}
                  onChange={e => setFormData({ ...formData, nameExtension: e.target.value })}
                  placeholder="Jr., III"
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Sex</label>
                <select
                  value={formData.gender}
                  onChange={e => setFormData({ ...formData, gender: e.target.value as 'Male' | 'Female' })}
                  className="enterprise-input"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>
              <div>
                <label className="enterprise-label">General Average / Action</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    value={formData.generalAverage || ''}
                    onChange={e => setFormData({ ...formData, generalAverage: e.target.value ? parseFloat(e.target.value) : null })}
                    placeholder="85.5"
                    className="enterprise-input w-24"
                  />
                  <select
                    value={formData.actionTaken || ''}
                    onChange={e => setFormData({ ...formData, actionTaken: e.target.value })}
                    className="enterprise-input flex-1"
                  >
                    <option value="">-- Action --</option>
                    <option value="PROMOTED">PROMOTED</option>
                    <option value="CONDITIONAL">CONDITIONAL</option>
                    <option value="RETAINED">RETAINED</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-1 mb-3">
              Personal &amp; Academic History
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="enterprise-label">Date of Birth</label>
                <input
                  type="date"
                  value={formData.dateOfBirth || ''}
                  onChange={e => setFormData({ ...formData, dateOfBirth: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Place of Birth</label>
                <input
                  type="text"
                  value={formData.placeOfBirth || ''}
                  onChange={e => setFormData({ ...formData, placeOfBirth: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Citizenship</label>
                <input
                  type="text"
                  value={formData.citizenship || ''}
                  onChange={e => setFormData({ ...formData, citizenship: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Contact Number</label>
                <input
                  type="text"
                  value={formData.contactNumber || ''}
                  onChange={e => setFormData({ ...formData, contactNumber: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Previous School</label>
                <input
                  type="text"
                  value={formData.previousSchool || ''}
                  onChange={e => setFormData({ ...formData, previousSchool: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Previous Grade</label>
                <input
                  type="text"
                  value={formData.previousGrade || ''}
                  onChange={e => setFormData({ ...formData, previousGrade: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="enterprise-label">Home Address (Full / Summary)</label>
                <input
                  type="text"
                  value={formData.address || ''}
                  onChange={e => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Optional single-line summary (auto-composed from SF1 parts if blank)"
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Mother Tongue (SF1)</label>
                <input
                  type="text"
                  value={formData.motherTongue || ''}
                  onChange={e => setFormData({ ...formData, motherTongue: e.target.value })}
                  placeholder="e.g. Tagalog"
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">IP / Ethnic Group (SF1)</label>
                <input
                  type="text"
                  value={formData.ipGroup || ''}
                  onChange={e => setFormData({ ...formData, ipGroup: e.target.value })}
                  placeholder="e.g. None / Aeta"
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Religion (SF1)</label>
                <input
                  type="text"
                  value={formData.religion || ''}
                  onChange={e => setFormData({ ...formData, religion: e.target.value })}
                  placeholder="e.g. Roman Catholic"
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">House # / Street / Purok</label>
                <input
                  type="text"
                  value={formData.addressStreet || ''}
                  onChange={e => setFormData({ ...formData, addressStreet: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Barangay (SF1)</label>
                <input
                  type="text"
                  value={formData.addressBarangay || ''}
                  onChange={e => setFormData({ ...formData, addressBarangay: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">City / Municipality (SF1)</label>
                <input
                  type="text"
                  value={formData.addressCity || ''}
                  onChange={e => setFormData({ ...formData, addressCity: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Province (SF1)</label>
                <input
                  type="text"
                  value={formData.addressProvince || ''}
                  onChange={e => setFormData({ ...formData, addressProvince: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="enterprise-label">SF1 Remark / Indicator</label>
                <div className="flex gap-2">
                  <select
                    value=""
                    onChange={e => {
                      const code = e.target.value;
                      if (!code) return;
                      setFormData({
                        ...formData,
                        sf1Remarks: formData.sf1Remarks
                          ? `${code} - ${formData.sf1Remarks}`
                          : code,
                      });
                    }}
                    className="enterprise-input w-44"
                  >
                    <option value="">Insert Indicator…</option>
                    {SF1_INDICATORS.map(ind => (
                      <option key={ind.code} value={ind.code}>
                        {ind.code} — {ind.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={formData.sf1Remarks || ''}
                    onChange={e => setFormData({ ...formData, sf1Remarks: e.target.value })}
                    placeholder="e.g. T/I Date: 2025-07-02, LWD, CCT"
                    className="enterprise-input flex-1"
                  />
                </div>
              </div>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-1 mb-3">
              Family &amp; Emergency Contacts
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="enterprise-label">Father&apos;s Name</label>
                <input
                  type="text"
                  value={familyData.fatherName || ''}
                  onChange={e => setFamilyData({ ...familyData, fatherName: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Mother&apos;s Name</label>
                <input
                  type="text"
                  value={familyData.motherName || ''}
                  onChange={e => setFamilyData({ ...familyData, motherName: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Guardian Name</label>
                <input
                  type="text"
                  value={familyData.guardianName || ''}
                  onChange={e => setFamilyData({ ...familyData, guardianName: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Guardian Relationship</label>
                <input
                  type="text"
                  value={familyData.guardianRelationship || ''}
                  onChange={e => setFamilyData({ ...familyData, guardianRelationship: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Emergency Contact Name</label>
                <input
                  type="text"
                  value={familyData.emergencyContactName || ''}
                  onChange={e => setFamilyData({ ...familyData, emergencyContactName: e.target.value })}
                  className="enterprise-input"
                />
              </div>
              <div>
                <label className="enterprise-label">Emergency Contact Number</label>
                <input
                  type="text"
                  value={familyData.emergencyContactNumber || ''}
                  onChange={e => setFamilyData({ ...familyData, emergencyContactNumber: e.target.value })}
                  className="enterprise-input"
                />
              </div>
            </div>
          </div>
        </div>
      </EnterpriseModal>

      {/* Previous SY Import Modal */}
      <EnterpriseModal
        open={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        title="Import Promoted Students from Previous School Year"
        subtitle={`Target School Year: SY ${schoolYear}`}
        size="xl"
        footer={
          <>
            <button onClick={() => setIsImportModalOpen(false)} className="btn-ghost">Cancel</button>
            <button
              onClick={processImport}
              disabled={selectedCandidates.length === 0 || importing}
              className="btn-primary"
            >
              {importing ? 'Importing…' : `Import ${selectedCandidates.length} Selected`}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Source School Year (e.g., 2023-2024)"
              value={sourceSY}
              onChange={e => setSourceSY(e.target.value)}
              className="enterprise-input flex-1"
            />
            <button onClick={fetchImportCandidates} className="btn-primary">
              Scan Records
            </button>
          </div>

          {importCandidates.length > 0 ? (
            <div className="border border-slate-200 rounded-md overflow-hidden max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="p-2.5 w-9">
                      <input
                        type="checkbox"
                        checked={selectedCandidates.length === importCandidates.length}
                        onChange={() =>
                          setSelectedCandidates(
                            selectedCandidates.length === importCandidates.length
                              ? []
                              : importCandidates.map(c => c.id)
                          )
                        }
                      />
                    </th>
                    <th className="p-2.5 font-semibold text-slate-500 uppercase text-[11px]">LRN</th>
                    <th className="p-2.5 font-semibold text-slate-500 uppercase text-[11px]">Name</th>
                    <th className="p-2.5 font-semibold text-slate-500 uppercase text-[11px]">Promotion Path</th>
                    <th className="p-2.5 font-semibold text-slate-500 uppercase text-[11px]">Action Taken</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {importCandidates.map(c => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="p-2.5">
                        <input
                          type="checkbox"
                          checked={selectedCandidates.includes(c.id)}
                          onChange={() =>
                            setSelectedCandidates(prev =>
                              prev.includes(c.id) ? prev.filter(id => id !== c.id) : [...prev, c.id]
                            )
                          }
                        />
                      </td>
                      <td className="p-2.5 font-mono text-[11px]">{c.lrn}</td>
                      <td className="p-2.5 font-semibold text-slate-800">{c.lastName}, {c.firstName}</td>
                      <td className="p-2.5 text-slate-600">{c.gradeLevel} → {getNextGradeLevel(c.gradeLevel)}</td>
                      <td className="p-2.5">
                        <StatusBadge tone="indigo">{c.actionTaken || c.kinderAppraisal}</StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-md">
              {sourceSY ? 'No eligible promoted records found or already enrolled.' : 'Enter a source school year and click Scan Records.'}
            </div>
          )}
        </div>
      </EnterpriseModal>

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
      `,
      }} />
    </div>
  );
};

export default StudentsPage;
