import React, { useMemo, useState, useEffect } from 'react';
import { db } from '../db';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Teacher, Student, Section, countMaxConsecutiveAbsences, getDefaultSF2SchoolDays } from '../types';
import DataTable, { DataTableColumn } from '../components/DataTable';
import { KpiStrip, StatusBadge } from '../components/EnterpriseUI';

interface DashboardProps {
  setCurrentTab?: (tab: string) => void;
  schoolYear: string;
}

const GRADE_COLORS = ['#2563EB', '#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#6366F1', '#14B8A6', '#64748B'];

interface GradeBreakdownRow {
  gradeLevel: string;
  sectionCount: number;
  male: number;
  female: number;
  enrolled: number;
  drafts: number;
  capacity: number;
  occupancyPct: number;
}

interface SectionAuditRow extends Section {
  adviserName: string;
  enrolledCount: number;
  maleCount: number;
  femaleCount: number;
  occupancyPct: number;
}

const Dashboard: React.FC<DashboardProps> = ({ setCurrentTab, schoolYear }) => {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [sf2Summary, setSf2Summary] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');

  const currentMonthKey = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [teachersData, studentsData, sectionsData, sf2Data] = await Promise.all([
          db.getTeachers(),
          db.getStudents(schoolYear),
          db.getSections(schoolYear),
          db.getSF2Summary(schoolYear, currentMonthKey),
        ]);
        setTeachers(teachersData);
        setStudents(studentsData);
        setSections(sectionsData);
        setSf2Summary(sf2Data);
      } catch (error) {
        console.error('Failed to fetch data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [schoolYear, currentMonthKey]);

  const stats = useMemo(() => {
    const enrolledStudents = students.filter(s => s.enrollmentStatus === 'ENROLLED');
    const draftStudents = students.filter(s => s.enrollmentStatus === 'DRAFT');
    const totalStudents = enrolledStudents.length;
    const maleCount = enrolledStudents.filter(s => s.gender === 'Male').length;
    const femaleCount = enrolledStudents.filter(s => s.gender === 'Female').length;
    const totalTeachers = teachers.length;
    const activeAdvisers = sections.filter(s => s.adviserId !== null).length;
    const pendingAdvisers = sections.filter(s => s.adviserId === null).length;
    const totalCapacity = sections.reduce((sum, s) => sum + (s.capacity || 0), 0);

    const gradeMap = new Map<string, GradeBreakdownRow>();
    const ensureGrade = (gl: string): GradeBreakdownRow => {
      const existing = gradeMap.get(gl);
      if (existing) return existing;
      const created: GradeBreakdownRow = {
        gradeLevel: gl,
        sectionCount: 0,
        male: 0,
        female: 0,
        enrolled: 0,
        drafts: 0,
        capacity: 0,
        occupancyPct: 0,
      };
      gradeMap.set(gl, created);
      return created;
    };

    sections.forEach(sec => {
      const row = ensureGrade(sec.gradeLevel || 'Unspecified');
      row.sectionCount += 1;
      row.capacity += sec.capacity || 0;
    });

    enrolledStudents.forEach(s => {
      const row = ensureGrade(s.gradeLevel || 'Unspecified');
      row.enrolled += 1;
      if (s.gender === 'Male') row.male += 1;
      else row.female += 1;
    });

    draftStudents.forEach(s => {
      const row = ensureGrade(s.gradeLevel || 'Unspecified');
      row.drafts += 1;
    });

    const gradeRows = Array.from(gradeMap.values()).map(r => ({
      ...r,
      occupancyPct: r.capacity > 0 ? Math.round((r.enrolled / r.capacity) * 100) : 0,
    }));

    const chartData = gradeRows.map(r => ({ name: r.gradeLevel, value: r.enrolled }));

    const sectionAuditRows: SectionAuditRow[] = sections.map(sec => {
      const secStudents = enrolledStudents.filter(s => s.sectionId === sec.id);
      const adviser = teachers.find(t => t.id === sec.adviserId);
      const enrolledCount = secStudents.length;
      return {
        ...sec,
        adviserName: adviser?.name || 'Unassigned',
        enrolledCount,
        maleCount: secStudents.filter(s => s.gender === 'Male').length,
        femaleCount: secStudents.filter(s => s.gender === 'Female').length,
        occupancyPct: sec.capacity > 0 ? Math.round((enrolledCount / sec.capacity) * 100) : 0,
      };
    });

    const defaultDays = getDefaultSF2SchoolDays(currentMonthKey);
    let sf2Absences = 0;
    let sf2RecordedDays = 0;
    let consec5Alerts = 0;
    sf2Summary.forEach(rec => {
      const days = Array.isArray(rec.schoolDays) && rec.schoolDays.length > 0 ? rec.schoolDays : defaultDays;
      const codes = rec.dailyCodes || {};
      sf2RecordedDays += days.length;
      days.forEach((d: any) => {
        if (codes[d.date] === 'A') sf2Absences++;
      });
      if (countMaxConsecutiveAbsences(codes, days) >= 5) consec5Alerts++;
    });
    const attendanceRatePct =
      sf2RecordedDays > 0 ? (((sf2RecordedDays - sf2Absences) / sf2RecordedDays) * 100).toFixed(1) : '—';

    return {
      totalStudents,
      draftCount: draftStudents.length,
      maleCount,
      femaleCount,
      totalTeachers,
      activeAdvisers,
      pendingAdvisers,
      totalCapacity,
      gradeRows,
      chartData,
      sectionAuditRows,
      attendanceRatePct,
      consec5Alerts,
      sf2TrackedCount: sf2Summary.length,
    };
  }, [students, teachers, sections, sf2Summary, currentMonthKey]);

  const filteredSections = useMemo(() => {
    if (gradeFilter === 'ALL') return stats.sectionAuditRows;
    return stats.sectionAuditRows.filter(s => s.gradeLevel === gradeFilter);
  }, [stats.sectionAuditRows, gradeFilter]);

  const gradeColumns: DataTableColumn<GradeBreakdownRow>[] = [
    {
      id: 'gradeLevel',
      header: 'Grade Level',
      sortValue: r => r.gradeLevel,
      cell: r => <span className="font-semibold text-slate-900">{r.gradeLevel}</span>,
    },
    {
      id: 'sections',
      header: 'Sections',
      align: 'right',
      sortValue: r => r.sectionCount,
      cell: r => <span className="tabular-nums font-medium">{r.sectionCount}</span>,
    },
    {
      id: 'male',
      header: 'Male',
      align: 'right',
      sortValue: r => r.male,
      cell: r => <span className="tabular-nums text-blue-700 font-medium">{r.male}</span>,
    },
    {
      id: 'female',
      header: 'Female',
      align: 'right',
      sortValue: r => r.female,
      cell: r => <span className="tabular-nums text-rose-600 font-medium">{r.female}</span>,
    },
    {
      id: 'enrolled',
      header: 'Enrolled',
      align: 'right',
      sortValue: r => r.enrolled,
      cell: r => <span className="tabular-nums font-bold text-slate-900">{r.enrolled}</span>,
    },
    {
      id: 'drafts',
      header: 'Drafts',
      align: 'right',
      sortValue: r => r.drafts,
      cell: r => (
        <span className={`tabular-nums font-semibold ${r.drafts > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
          {r.drafts}
        </span>
      ),
    },
    {
      id: 'capacity',
      header: 'Capacity',
      align: 'right',
      sortValue: r => r.occupancyPct,
      cell: r => (
        <div className="flex items-center justify-end gap-2">
          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${r.occupancyPct >= 95 ? 'bg-rose-500' : 'bg-blue-600'}`}
              style={{ width: `${Math.min(r.occupancyPct, 100)}%` }}
            />
          </div>
          <span className="tabular-nums text-[11px] font-medium text-slate-600 w-14 text-right">
            {r.enrolled}/{r.capacity}
          </span>
        </div>
      ),
    },
  ];

  const sectionColumns: DataTableColumn<SectionAuditRow>[] = [
    {
      id: 'gradeLevel',
      header: 'Grade',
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
      id: 'shift',
      header: 'Shift',
      align: 'center',
      sortValue: r => r.shift,
      cell: r => <StatusBadge tone={r.shift === 'AM' ? 'blue' : 'indigo'}>{r.shift}</StatusBadge>,
    },
    {
      id: 'room',
      header: 'Room',
      sortValue: r => r.room,
      cell: r => <span className="text-slate-600">{r.room || '—'}</span>,
    },
    {
      id: 'adviser',
      header: 'Adviser',
      sortValue: r => r.adviserName,
      cell: r => (
        <span className={r.adviserId ? 'font-medium text-slate-800' : 'text-amber-700 font-medium'}>
          {r.adviserName}
        </span>
      ),
    },
    {
      id: 'split',
      header: 'M / F',
      align: 'center',
      sortValue: r => r.enrolledCount,
      cell: r => (
        <span className="tabular-nums text-[11px] text-slate-600">
          <span className="text-blue-700 font-semibold">{r.maleCount}</span> /{' '}
          <span className="text-rose-600 font-semibold">{r.femaleCount}</span>
        </span>
      ),
    },
    {
      id: 'occupancy',
      header: 'Occupancy',
      align: 'right',
      sortValue: r => r.occupancyPct,
      cell: r => (
        <div className="flex items-center justify-end gap-2">
          <div className="w-20 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${r.occupancyPct >= 95 ? 'bg-rose-500' : r.occupancyPct >= 75 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
              style={{ width: `${Math.min(r.occupancyPct, 100)}%` }}
            />
          </div>
          <span className="tabular-nums font-semibold text-slate-800 w-16 text-right">
            {r.enrolledCount}/{r.capacity} ({r.occupancyPct}%)
          </span>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      align: 'center',
      sortValue: r => r.status,
      cell: r => (
        <StatusBadge tone={r.adviserId ? 'green' : 'amber'} dot>
          {r.adviserId ? 'Ready' : 'No Adviser'}
        </StatusBadge>
      ),
    },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top KPI Strip */}
      <KpiStrip
        items={[
          {
            label: 'Total Enrolled',
            value: stats.totalStudents,
            sub: `${stats.maleCount}M · ${stats.femaleCount}F`,
            tone: 'blue',
            onClick: () => setCurrentTab?.('students'),
          },
          {
            label: 'Pending Drafts',
            value: stats.draftCount,
            sub: 'Awaiting section',
            tone: stats.draftCount > 0 ? 'amber' : 'emerald',
            onClick: () => setCurrentTab?.('sections'),
          },
          {
            label: 'Sections & Capacity',
            value: sections.length,
            sub: `${stats.totalCapacity} total seats`,
            tone: 'indigo',
            onClick: () => setCurrentTab?.('sections'),
          },
          {
            label: 'Active Faculty',
            value: stats.totalTeachers,
            sub: 'SF7 Registry',
            tone: 'emerald',
            onClick: () => setCurrentTab?.('teachers'),
          },
          {
            label: 'Adviser Coverage',
            value: `${stats.activeAdvisers}/${sections.length}`,
            sub: stats.pendingAdvisers > 0 ? `${stats.pendingAdvisers} unassigned` : '100% assigned',
            tone: stats.pendingAdvisers > 0 ? 'amber' : 'emerald',
            onClick: () => setCurrentTab?.('master-list'),
          },
          {
            label: 'SF2 Attendance Rate',
            value: stats.attendanceRatePct === '—' ? '—' : `${stats.attendanceRatePct}%`,
            sub: stats.consec5Alerts > 0 ? `${stats.consec5Alerts} with 5+ absences` : `${stats.sf2TrackedCount} tracked (${currentMonthKey})`,
            tone: stats.consec5Alerts > 0 ? 'rose' : 'emerald',
            onClick: () => setCurrentTab?.('sf2'),
          },
        ]}
      />

      {/* Quick Operations Bar */}
      <div className="page-toolbar">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">Quick Operations</span>
          <span className="text-slate-300">|</span>
          <span className="text-[11px] text-slate-500">Jump directly to operational workflows for SY {schoolYear}</span>
        </div>
        <div className="action-group">
          <button onClick={() => setCurrentTab?.('students')} className="btn-ghost">Students Master</button>
          <button onClick={() => setCurrentTab?.('sections')} className="btn-ghost">Sectioning &amp; Drafts</button>
          <button onClick={() => setCurrentTab?.('schedules')} className="btn-ghost">Class Schedules</button>
          <button onClick={() => setCurrentTab?.('sf1')} className="btn-ghost">SF1 Register</button>
          <button onClick={() => setCurrentTab?.('sf2')} className="btn-ghost">SF2 Attendance</button>
          <button onClick={() => setCurrentTab?.('sf5')} className="btn-ghost">SF5 Promotion</button>
          <button onClick={() => setCurrentTab?.('import')} className="btn-primary">Import Spreadsheet</button>
        </div>
      </div>

      {/* Grade Breakdown Data Table + Distribution Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7">
          <DataTable
            title="Grade-Level Enrollment & Capacity Breakdown"
            subtitle={`Aggregated learner counts and seating utilization for SY ${schoolYear}`}
            data={stats.gradeRows}
            columns={gradeColumns}
            getRowId={r => r.gradeLevel}
            defaultPageSize={-1}
            pageSizeOptions={[15, -1]}
            enableDensityToggle={false}
            enableColumnVisibility={false}
            csvFilename={`Grade_Breakdown_${schoolYear}.csv`}
            maxHeight="340px"
            onRowClick={r => setGradeFilter(prev => (prev === r.gradeLevel ? 'ALL' : r.gradeLevel))}
          />
        </div>

        <div className="xl:col-span-5 enterprise-panel p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Enrollment Distribution</h3>
              <p className="text-[11px] text-slate-500">Enrolled learners per grade level</p>
            </div>
            <StatusBadge tone="blue">SY {schoolYear}</StatusBadge>
          </div>
          <div className="flex-1 min-h-[240px]">
            {stats.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 600, fill: '#64748B' }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '6px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                      boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                    }}
                    cursor={{ fill: '#F8FAFC' }}
                  />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]} barSize={28}>
                    {stats.chartData.map((_, i) => (
                      <Cell key={i} fill={GRADE_COLORS[i % GRADE_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No enrollment data recorded for SY {schoolYear}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full Section Readiness & Occupancy DataTable */}
      <DataTable
        title="Section Occupancy & Advisory Audit"
        subtitle="Complete section-level capacity tracking and adviser assignment status"
        data={filteredSections}
        columns={sectionColumns}
        getRowId={r => r.id}
        searchPlaceholder="Search section, room, or adviser..."
        searchFilter={(r, q) =>
          r.name.toLowerCase().includes(q) ||
          r.gradeLevel.toLowerCase().includes(q) ||
          r.adviserName.toLowerCase().includes(q) ||
          (r.room || '').toLowerCase().includes(q)
        }
        toolbarLeft={
          <select
            value={gradeFilter}
            onChange={e => setGradeFilter(e.target.value)}
            className="enterprise-select"
          >
            <option value="ALL">All Grades</option>
            {Array.from(new Set(sections.map(s => s.gradeLevel))).map(gl => (
              <option key={gl} value={gl}>{gl}</option>
            ))}
          </select>
        }
        toolbarRight={
          <button onClick={() => setCurrentTab?.('sections')} className="btn-primary">
            Manage Sections
          </button>
        }
        onResetFilters={() => setGradeFilter('ALL')}
        csvFilename={`Section_Audit_${schoolYear}.csv`}
        defaultSort={{ id: 'gradeLevel', dir: 'asc' }}
      />
    </div>
  );
};

export default Dashboard;
