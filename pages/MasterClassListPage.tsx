import React, { useState, useMemo, useEffect } from 'react';
import { db } from '../db';
import { GradeLevel, Section, Student, Teacher } from '../types';
import DataTable, { DataTableColumn } from '../components/DataTable';
import { KpiStrip, StatusBadge } from '../components/EnterpriseUI';

interface MasterClassListPageProps {
  schoolYear: string;
}

const MasterClassListPage: React.FC<MasterClassListPageProps> = ({ schoolYear: currentSchoolYear }) => {
  const [filterGrade, setFilterGrade] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [selectedProfileSection, setSelectedProfileSection] = useState<any>(null);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [settings, setSettings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [teachersData, studentsData, sectionsData, settingsData] = await Promise.all([
          db.getTeachers(),
          db.getStudents(currentSchoolYear),
          db.getSections(currentSchoolYear),
          db.getSettings(),
        ]);
        setTeachers(teachersData);
        setStudents(studentsData.filter(s => s.enrollmentStatus === 'ENROLLED'));
        setSections(sectionsData);
        setSettings(settingsData);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [currentSchoolYear]);

  const getSetting = (key: string) => settings.find((s: any) => s.setting_key === key)?.setting_value;
  const schoolYear = currentSchoolYear;
  const govName = getSetting('header_government_name') || 'Republic of the Philippines';
  const deptName = getSetting('header_department_name') || 'Department of Education';
  const region = getSetting('header_region') || 'Region IV-A CALABARZON';
  const division = getSetting('header_division') || 'Division of City Schools';
  const sf7Title = getSetting('sf7_title') || 'Digital School Form 7 (SF7)';

  const classList = useMemo(() => {
    return sections
      .map(section => {
        const adviser = teachers.find(t => t.id === section.adviserId);
        const sectionStudents = students.filter(s => s.sectionId === section.id);
        const maleCount = sectionStudents.filter(s => s.gender === 'Male').length;
        const femaleCount = sectionStudents.filter(s => s.gender === 'Female').length;

        return {
          ...section,
          adviserName: adviser ? adviser.name : 'Unassigned',
          adviserPosition: adviser ? adviser.position : '',
          adviserStatus: adviser ? adviser.status : '',
          totalStudents: sectionStudents.length,
          maleCount,
          femaleCount,
          occupancyRate: section.capacity > 0 ? Math.round((sectionStudents.length / section.capacity) * 100) : 0,
        };
      })
      .filter(item => filterGrade === 'ALL' || item.gradeLevel === filterGrade)
      .sort((a, b) => a.gradeLevel.localeCompare(b.gradeLevel) || a.name.localeCompare(b.name));
  }, [sections, teachers, students, filterGrade]);

  const kpi = useMemo(() => {
    const totalStudents = classList.reduce((acc, c) => acc + c.totalStudents, 0);
    const male = classList.reduce((acc, c) => acc + c.maleCount, 0);
    const female = classList.reduce((acc, c) => acc + c.femaleCount, 0);
    const unassigned = classList.filter(c => !c.adviserId).length;
    return { sectionsCount: classList.length, totalStudents, male, female, unassigned };
  }, [classList]);

  const getSectionStudents = (sectionId: string) =>
    students.filter(s => s.sectionId === sectionId).sort((a, b) => a.lastName.localeCompare(b.lastName));

  const openPreview = (section: any) => {
    setSelectedProfileSection(section);
    setIsProfileOpen(true);
  };

  const columns: DataTableColumn<(typeof classList)[number]>[] = [
    {
      id: 'gradeLevel',
      header: 'Grade Level',
      sortValue: r => r.gradeLevel,
      cell: r => <span className="font-medium text-slate-700 whitespace-nowrap">{r.gradeLevel}</span>,
    },
    {
      id: 'name',
      header: 'Section',
      sortValue: r => r.name,
      cell: r => <span className="font-semibold text-slate-900">{r.name}</span>,
    },
    {
      id: 'room',
      header: 'Room',
      sortValue: r => r.room || '',
      cell: r => <span className="text-slate-600">{r.room || 'TBD'}</span>,
    },
    {
      id: 'shift',
      header: 'Shift',
      align: 'center',
      sortValue: r => r.shift,
      cell: r => <StatusBadge tone={r.shift === 'AM' ? 'blue' : 'indigo'}>{r.shift}</StatusBadge>,
    },
    {
      id: 'adviser',
      header: 'Adviser',
      sortValue: r => r.adviserName,
      cell: r => (
        <div>
          <div className={`font-medium ${r.adviserId ? 'text-slate-900' : 'text-amber-700'}`}>
            {r.adviserName}
          </div>
          {r.adviserPosition && (
            <div className="text-[10px] text-slate-400">{r.adviserPosition}</div>
          )}
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      align: 'center',
      sortValue: r => (r.adviserId ? 'Finalized' : 'Unassigned'),
      cell: r => (
        <StatusBadge tone={r.adviserId ? 'indigo' : 'amber'} dot>
          {r.adviserId ? 'Finalized' : 'Needs Adviser'}
        </StatusBadge>
      ),
    },
    {
      id: 'male',
      header: 'M',
      align: 'right',
      sortValue: r => r.maleCount,
      cell: r => <span className="tabular-nums text-blue-700 font-medium">{r.maleCount}</span>,
    },
    {
      id: 'female',
      header: 'F',
      align: 'right',
      sortValue: r => r.femaleCount,
      cell: r => <span className="tabular-nums text-rose-600 font-medium">{r.femaleCount}</span>,
    },
    {
      id: 'total',
      header: 'Enrolled',
      align: 'right',
      sortValue: r => r.totalStudents,
      cell: r => (
        <span className="tabular-nums font-bold text-slate-900">
          {r.totalStudents} / {r.capacity}
        </span>
      ),
    },
    {
      id: 'occupancy',
      header: 'Occupancy',
      align: 'right',
      sortValue: r => r.occupancyRate,
      cell: r => (
        <div className="flex items-center justify-end gap-2">
          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${r.occupancyRate >= 95 ? 'bg-rose-500' : 'bg-blue-600'}`}
              style={{ width: `${Math.min(r.occupancyRate, 100)}%` }}
            />
          </div>
          <span className="tabular-nums text-[11px] font-medium text-slate-600 w-9 text-right">
            {r.occupancyRate}%
          </span>
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      hideable: false,
      sortable: false,
      headerClassName: 'no-print',
      cellClassName: 'no-print',
      cell: r => (
        <button onClick={() => openPreview(r)} className="btn-primary py-1 px-2.5 text-[11px]">
          Preview Form
        </button>
      ),
    },
  ];

  if (isProfileOpen && selectedProfileSection) {
    return (
      <div className="space-y-4">
        <div className="page-toolbar no-print">
          <button onClick={() => setIsProfileOpen(false)} className="btn-ghost">
            ← Back to Master Class List
          </button>
          <button onClick={() => window.print()} className="btn-dark">
            Print Formal Registry
          </button>
        </div>

        {/* FORMAL DOCUMENT START */}
        <div className="bg-white p-[0.75in] print:p-0 border border-slate-200 rounded-lg shadow-sm print:shadow-none print:border-none mx-auto w-full max-w-4xl min-h-[11.69in] flex flex-col">
          <div className="text-center mb-8 border-b-2 border-gray-900 pb-5 print:pb-4">
            <p className="text-[11px] uppercase font-bold text-gray-500 tracking-[0.2em] mb-1">{govName}</p>
            <p className="text-[16px] font-black uppercase tracking-[0.1em] text-gray-900">{deptName}</p>
            <p className="text-[11px] font-bold mt-1 text-gray-600 uppercase tracking-widest">{region}</p>
            <p className="text-[11px] font-bold text-gray-600 uppercase tracking-widest">{division}</p>

            <div className="mt-6">
              <h2 className="text-2xl font-black uppercase tracking-tight text-gray-900 leading-none">{sf7Title}</h2>
              <p className="text-[10px] font-bold text-gray-500 uppercase tracking-[0.3em] mt-2">
                School Personnel Assignment &amp; Advisory Profile
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-0 mb-6 border-2 border-gray-900">
            <div className="border-r-2 border-b-2 lg:border-b-0 border-gray-900 p-3 bg-gray-50 print:bg-white text-center">
              <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest mb-1">Grade Level</p>
              <p className="font-black text-gray-900 text-base uppercase leading-none">{selectedProfileSection.gradeLevel}</p>
            </div>
            <div className="border-r-0 lg:border-r-2 border-b-2 lg:border-b-0 border-gray-900 p-3 text-center">
              <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest mb-1">Section Name</p>
              <p className="font-black text-gray-900 text-base uppercase leading-none">{selectedProfileSection.name}</p>
            </div>
            <div className="border-r-2 border-gray-900 p-3 bg-gray-50 print:bg-white text-center">
              <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest mb-1">Shift / Time</p>
              <p className="font-black text-gray-900 text-base uppercase leading-none">{selectedProfileSection.shift} Shift</p>
            </div>
            <div className="p-3 text-center">
              <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest mb-1">Room Assignment</p>
              <p className="font-black text-gray-900 text-base uppercase leading-none">{selectedProfileSection.room || 'TBD'}</p>
            </div>
          </div>

          <div className="mb-6 p-5 border-2 border-gray-900 bg-slate-900 text-white flex flex-col md:flex-row items-center justify-between gap-4 print:bg-white print:text-black">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-widest opacity-70 print:opacity-100 mb-1">
                Designated Section Adviser
              </p>
              <h3 className="text-xl font-black tracking-tight uppercase">{selectedProfileSection.adviserName}</h3>
              <div className="flex flex-wrap gap-2 mt-2">
                <span className="text-[9px] font-bold uppercase bg-white/10 px-2.5 py-0.5 rounded print:bg-gray-100">
                  {selectedProfileSection.adviserPosition || 'N/A'}
                </span>
                <span className="text-[9px] font-bold uppercase bg-white/10 px-2.5 py-0.5 rounded print:bg-gray-100">
                  {selectedProfileSection.adviserStatus || 'Regular Permanent'}
                </span>
              </div>
            </div>
            <div className="flex gap-6 text-center">
              <div>
                <span className="block text-xl font-black">{selectedProfileSection.maleCount}</span>
                <span className="text-[9px] uppercase tracking-widest opacity-70 print:opacity-100">Males</span>
              </div>
              <div>
                <span className="block text-xl font-black">{selectedProfileSection.femaleCount}</span>
                <span className="text-[9px] uppercase tracking-widest opacity-70 print:opacity-100">Females</span>
              </div>
              <div className="border-l border-white/20 pl-6 print:border-black">
                <span className="block text-2xl font-black">{selectedProfileSection.totalStudents}</span>
                <span className="text-[9px] uppercase tracking-widest opacity-70 print:opacity-100">Total</span>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto border-2 border-gray-900">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-100 text-[10px] font-black text-gray-900 uppercase tracking-widest border-b-2 border-gray-900">
                  <th className="px-4 py-2.5 w-12 border-r-2 border-gray-900 text-center">NO.</th>
                  <th className="px-4 py-2.5 w-40 border-r-2 border-gray-900">LRN Number</th>
                  <th className="px-4 py-2.5 border-r-2 border-gray-900">Student Full Name (Last, First)</th>
                  <th className="px-4 py-2.5 w-16 text-center">Sex</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-900">
                {getSectionStudents(selectedProfileSection.id).map((student, idx) => (
                  <tr key={student.id} className="print:break-inside-avoid">
                    <td className="px-4 py-2 text-center font-bold text-gray-500 print:text-black border-r-2 border-gray-900">{idx + 1}</td>
                    <td className="px-4 py-2 font-mono text-xs text-gray-700 print:text-black border-r-2 border-gray-900">{student.lrn}</td>
                    <td className="px-4 py-2 font-bold text-gray-900 uppercase text-xs border-r-2 border-gray-900">
                      {student.lastName}, {student.firstName}
                    </td>
                    <td className="px-4 py-2 text-center font-bold text-xs text-gray-600 print:text-black">
                      {student.gender.charAt(0)}
                    </td>
                  </tr>
                ))}
                {getSectionStudents(selectedProfileSection.id).length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-16 text-center text-gray-400 font-bold">
                      No official student records found for this section.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-16 px-4 pb-6 print:pb-0">
            <div className="text-center">
              <div className="border-b-2 border-gray-900 h-12 flex items-end justify-center">
                <span className="font-black uppercase text-xs">{selectedProfileSection.adviserName}</span>
              </div>
              <p className="text-[10px] font-black uppercase tracking-widest mt-2 text-gray-900">Signature of Section Adviser</p>
              <p className="text-[8px] text-gray-400 font-bold mt-1 uppercase">Date Signed: {new Date().toLocaleDateString()}</p>
            </div>
            <div className="text-center">
              <div className="border-b-2 border-gray-900 h-12 flex items-end justify-center">
                <span className="font-bold uppercase tracking-widest text-[10px] text-gray-300">OFFICIAL REGISTRAR SEAL</span>
              </div>
              <p className="text-[10px] font-black uppercase tracking-widest mt-2 text-gray-900">Verified By: School Registrar</p>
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
          { label: 'Active Sections', value: kpi.sectionsCount, sub: `SY ${schoolYear}`, tone: 'blue' },
          { label: 'Total Enrolled', value: kpi.totalStudents, sub: 'Official rosters', tone: 'emerald' },
          { label: 'Gender Split', value: `${kpi.male}M / ${kpi.female}F`, sub: 'Enrolled learners', tone: 'indigo' },
          { label: 'Needs Adviser', value: kpi.unassigned, sub: 'Pending assignment', tone: kpi.unassigned > 0 ? 'amber' : 'emerald' },
        ]}
      />

      {loading ? (
        <div className="enterprise-panel p-12 text-center text-xs text-slate-400">Loading master class list…</div>
      ) : (
        <DataTable
          title="Master Class Registry"
          subtitle={`Official section rosters and adviser assignments for SY ${schoolYear}`}
          data={classList}
          columns={columns}
          getRowId={r => r.id}
          searchPlaceholder="Search section, adviser, or room..."
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchFilter={(item, q) =>
            item.name.toLowerCase().includes(q) ||
            item.adviserName.toLowerCase().includes(q) ||
            (item.room || '').toLowerCase().includes(q) ||
            item.gradeLevel.toLowerCase().includes(q)
          }
          toolbarLeft={
            <select
              value={filterGrade}
              onChange={e => setFilterGrade(e.target.value)}
              className="enterprise-select"
            >
              <option value="ALL">All Grade Levels</option>
              {Object.values(GradeLevel).map(gl => (
                <option key={gl} value={gl}>{gl}</option>
              ))}
            </select>
          }
          toolbarRight={
            <button onClick={() => window.print()} className="btn-dark">Print List</button>
          }
          onResetFilters={() => {
            setSearchQuery('');
            setFilterGrade('ALL');
          }}
          csvFilename={`Master_Class_List_${schoolYear}.csv`}
          defaultSort={{ id: 'gradeLevel', dir: 'asc' }}
        />
      )}
    </div>
  );
};

export default MasterClassListPage;
