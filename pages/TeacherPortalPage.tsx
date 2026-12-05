import React, { useEffect, useState } from 'react';
import { db } from '../db';

interface Props { schoolYear: string; }

const TeacherPortalPage: React.FC<Props> = ({ schoolYear }) => {
  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<'overview' | 'schedule' | 'assignments' | 'advisory'>('overview');
  const [error, setError] = useState('');

  useEffect(() => {
    db.getPortalData(schoolYear).then(setData).catch(e => setError(e instanceof Error ? e.message : 'Failed to load portal'));
  }, [schoolYear]);

  if (error) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700">{error}</div>;
  if (!data) return <div className="py-12 text-center text-slate-400">Loading teacher portal...</div>;
  const teacher = data.teacher;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-emerald-700 to-teal-700 p-5 text-white">
        <p className="text-xs font-bold uppercase opacity-70">Teacher Portal</p>
        <h2 className="mt-1 text-2xl font-bold">{teacher.name}</h2>
        <p className="mt-2 text-sm opacity-90">{teacher.position} · Employee ID {teacher.employeeId}</p>
      </div>
      <div className="flex gap-2 overflow-x-auto">
        {(['overview', 'schedule', 'assignments', 'advisory'] as const).map(item => (
          <button key={item} onClick={() => setTab(item)} className={`px-4 py-2 rounded-lg text-sm font-bold capitalize ${tab === item ? 'bg-emerald-600 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>{item}</button>
        ))}
      </div>
      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Teaching Loads</p><p className="mt-1 text-2xl font-bold">{data.assignments.length}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Scheduled Classes</p><p className="mt-1 text-2xl font-bold">{data.schedules.length}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Advisory Sections</p><p className="mt-1 text-2xl font-bold">{data.advisorySections.length}</p></div>
        </div>
      )}
      {tab === 'schedule' && (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white"><table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Time</th><th className="px-3 py-3 text-left">Subject</th><th className="px-3 py-3 text-left">Section</th><th className="px-3 py-3 text-left">Room</th></tr></thead><tbody>{data.schedules.map((row: any) => <tr key={row.id} className="border-t"><td className="px-3 py-3">{row.startTime}–{row.endTime}</td><td className="px-3 py-3 font-semibold">{row.subject}</td><td className="px-3 py-3">{row.sectionName}</td><td className="px-3 py-3">{row.room || '-'}</td></tr>)}</tbody></table></div>
      )}
      {tab === 'assignments' && (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white"><table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Subject</th><th className="px-3 py-3 text-left">Section</th><th className="px-3 py-3 text-center">Hours / Week</th></tr></thead><tbody>{data.assignments.map((row: any) => <tr key={row.id} className="border-t"><td className="px-3 py-3 font-semibold">{row.subjectName}</td><td className="px-3 py-3">{row.sectionName}</td><td className="px-3 py-3 text-center">{row.weeklyHours}</td></tr>)}</tbody></table></div>
      )}
      {tab === 'advisory' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{data.advisorySections.map((row: any) => <div key={row.id} className="rounded-xl border border-slate-200 bg-white p-4"><p className="font-bold">{row.name}</p><p className="mt-1 text-sm text-slate-500">{row.gradeLevel} · {row.shift} shift · Room {row.room || '-'}</p></div>)}</div>
      )}
    </div>
  );
};

export default TeacherPortalPage;
