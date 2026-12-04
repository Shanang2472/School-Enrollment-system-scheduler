
import React, { useMemo, useState, useEffect } from 'react';
import { db } from '../db';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Teacher, Student, Section } from '../types';

interface DashboardProps {
  setCurrentTab?: (tab: string) => void;
  schoolYear: string;
}

const GRADE_COLORS = ['#3B82F6','#6366F1','#8B5CF6','#EC4899','#F59E0B','#10B981','#14B8A6','#F97316'];

const Dashboard: React.FC<DashboardProps> = ({ setCurrentTab, schoolYear }) => {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [teachersData, studentsData, sectionsData] = await Promise.all([
          db.getTeachers(),
          db.getStudents(schoolYear),
          db.getSections(schoolYear)
        ]);
        setTeachers(teachersData);
        setStudents(studentsData);
        setSections(sectionsData);
      } catch (error) {
        console.error('Failed to fetch data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [schoolYear]);

  const stats = useMemo(() => {
    const enrolledStudents = students.filter(s => s.enrollmentStatus === 'ENROLLED');
    const draftCount      = students.filter(s => s.enrollmentStatus === 'DRAFT').length;
    const totalStudents   = enrolledStudents.length;
    const maleCount       = enrolledStudents.filter(s => s.gender === 'Male').length;
    const femaleCount     = enrolledStudents.filter(s => s.gender === 'Female').length;
    const totalTeachers   = teachers.length;
    const activeAdvisers  = sections.filter(s => s.adviserId !== null).length;
    const pendingAdvisers = sections.filter(s => s.adviserId === null).length;

    const gradeCounts: Record<string, number> = {};
    enrolledStudents.forEach(s => {
      gradeCounts[s.gradeLevel] = (gradeCounts[s.gradeLevel] || 0) + 1;
    });

    const chartData = Object.entries(gradeCounts).map(([name, value]) => ({ name, value }));

    return { totalStudents, draftCount, maleCount, femaleCount, totalTeachers, activeAdvisers, pendingAdvisers, chartData };
  }, [students, teachers, sections]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const statCards = [
    {
      label: 'Total Enrolled',
      value: stats.totalStudents,
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
      bg: 'bg-blue-50', color: 'text-blue-600',
      sub: `${stats.maleCount}M · ${stats.femaleCount}F`,
    },
    {
      label: 'Pending Drafts',
      value: stats.draftCount,
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
      bg: 'bg-amber-50', color: 'text-amber-600',
      sub: 'Awaiting section',
      onClick: () => setCurrentTab?.('sections'),
    },
    {
      label: 'Total Sections',
      value: sections.length,
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
        </svg>
      ),
      bg: 'bg-indigo-50', color: 'text-indigo-600',
      sub: `SY ${schoolYear}`,
      onClick: () => setCurrentTab?.('sections'),
    },
    {
      label: 'Active Teachers',
      value: stats.totalTeachers,
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
      bg: 'bg-green-50', color: 'text-green-600',
      sub: 'Faculty members',
    },
    {
      label: 'Advisers Assigned',
      value: `${stats.activeAdvisers}/${sections.length}`,
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
      ),
      bg: 'bg-purple-50', color: 'text-purple-600',
      sub: stats.pendingAdvisers > 0 ? `${stats.pendingAdvisers} pending` : 'All assigned',
    },
  ];

  return (
    <div className="space-y-6">
      {/* ── Stat Cards ────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            onClick={card.onClick}
            className={`stat-card group transition-all duration-200
              ${card.onClick ? 'cursor-pointer hover:border-blue-200 hover:shadow-md' : ''}
            `}
          >
            <div className={`stat-icon ${card.bg} ${card.color} group-hover:scale-110 transition-transform duration-200`}>
              {card.icon}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">{card.label}</p>
              <h3 className="text-2xl font-black text-gray-800 leading-none mt-0.5">{card.value}</h3>
              {card.sub && <p className="text-[10px] text-gray-400 font-semibold mt-1 truncate">{card.sub}</p>}
            </div>
          </div>
        ))}
      </div>

      {/* ── Charts / Section List ──────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Enrollment Chart */}
        <div className="card lg:col-span-3 p-5 sm:p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="section-heading">Students per Grade Level</h3>
            <span className="badge-blue">SY {schoolYear}</span>
          </div>
          <div className="h-[260px] w-full">
            {stats.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.chartData} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 700, fill: '#9CA3AF' }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#9CA3AF' }} />
                  <Tooltip
                    contentStyle={{ borderRadius: '12px', border: '1px solid #E5E7EB', boxShadow: '0 4px 24px rgba(0,0,0,0.08)' }}
                    cursor={{ fill: '#F9FAFB' }}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]} barSize={36}>
                    {stats.chartData.map((_, i) => (
                      <Cell key={i} fill={GRADE_COLORS[i % GRADE_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-gray-300 gap-2">
                <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <p className="text-xs font-bold">No enrollment data</p>
              </div>
            )}
          </div>
        </div>

        {/* Section Occupancy */}
        <div className="card lg:col-span-2 p-5 sm:p-6 flex flex-col">
          <h3 className="section-heading mb-4">Section Occupancy</h3>
          <div className="space-y-4 flex-1">
            {sections.slice(0, 6).map(section => {
              const count = students.filter(s => s.sectionId === section.id && s.enrollmentStatus === 'ENROLLED').length;
              const pct = section.capacity > 0 ? Math.min(Math.round((count / section.capacity) * 100), 100) : 0;
              const isFull = pct >= 90;
              return (
                <div key={section.id}>
                  <div className="flex justify-between items-center text-xs mb-1">
                    <span className="font-bold text-gray-700 truncate max-w-[60%]">{section.gradeLevel} – {section.name}</span>
                    <span className={`font-black ${isFull ? 'text-red-500' : 'text-gray-500'}`}>{count}/{section.capacity}</span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${isFull ? 'bg-red-500' : 'bg-blue-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {sections.length === 0 && (
              <div className="flex-1 flex items-center justify-center text-gray-300 text-sm font-bold">
                No sections yet
              </div>
            )}
          </div>
          <button
            onClick={() => setCurrentTab?.('sections')}
            className="btn-primary w-full justify-center mt-5 py-3 text-[11px]"
          >
            View All Sections
          </button>
        </div>
      </div>

      {/* ── Quick Links ───────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Import SF5 Data', tab: 'import', color: 'from-blue-500 to-blue-700', icon: (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
          )},
          { label: 'Manage Sections', tab: 'sections', color: 'from-indigo-500 to-indigo-700', icon: (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
          )},
          { label: 'SF5 Promotion', tab: 'sf5', color: 'from-purple-500 to-purple-700', icon: (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
          )},
          { label: 'System Settings', tab: 'settings', color: 'from-gray-600 to-gray-800', icon: (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
          )},
        ].map(link => (
          <button
            key={link.tab}
            onClick={() => setCurrentTab?.(link.tab)}
            className={`bg-gradient-to-br ${link.color} text-white p-5 rounded-2xl text-left hover:opacity-90 transition-all active:scale-95 shadow-md group`}
          >
            <div className="opacity-80 mb-3 group-hover:scale-110 transition-transform duration-200">{link.icon}</div>
            <p className="text-xs font-black uppercase tracking-wide leading-snug">{link.label}</p>
          </button>
        ))}
      </div>
    </div>
  );
};

export default Dashboard;
