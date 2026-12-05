import React, { useEffect, useMemo, useState } from 'react';
import { db } from '../db';

interface Props {
  schoolYear: string;
}

const StudentPortalPage: React.FC<Props> = ({ schoolYear }) => {
  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<'overview' | 'schedule' | 'grades' | 'attendance'>('overview');
  const [error, setError] = useState('');

  useEffect(() => {
    db.getPortalData(schoolYear).then(setData).catch(e => setError(e instanceof Error ? e.message : 'Failed to load portal'));
  }, [schoolYear]);

  const attendanceSummary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    (data?.attendance || []).forEach((row: any) => {
      Object.values(row.dailyCodes || {}).forEach((code: any) => {
        if (code === 'A') absent++;
        else if (code === 'TL' || code === 'TC') late++;
        else if (code === '' || code == null) present++;
      });
    });
    return { present, absent, late };
  }, [data]);

  if (error) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700">{error}</div>;
  if (!data) return <div className="py-12 text-center text-slate-400">Loading student portal...</div>;

  const student = data.student;
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-blue-700 to-indigo-700 p-5 text-white">
        <p className="text-xs font-bold uppercase opacity-70">Student Portal</p>
        <h2 className="mt-1 text-2xl font-bold">{student.firstName} {student.middleName || ''} {student.lastName}</h2>
        <p className="mt-2 text-sm opacity-90">{student.gradeLevel} · {student.sectionName || 'No section'} · LRN {student.lrn}</p>
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {(['overview', 'schedule', 'grades', 'attendance'] as const).map(item => (
          <button key={item} onClick={() => setTab(item)} className={`px-4 py-2 rounded-lg text-sm font-bold capitalize ${tab === item ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>{item}</button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">General Average</p><p className="mt-1 text-2xl font-bold">{student.generalAverage ?? '-'}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Attendance</p><p className="mt-1 text-lg font-bold"><span className="text-rose-600">{attendanceSummary.absent} absent</span> · {attendanceSummary.late} late</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Enrollment Status</p><p className="mt-1 text-lg font-bold">{student.enrollmentStatus || 'ENROLLED'}</p></div>
        </div>
      )}

      {tab === 'schedule' && (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Time</th><th className="px-3 py-3 text-left">Subject</th><th className="px-3 py-3 text-left">Teacher</th><th className="px-3 py-3 text-left">Days</th></tr></thead>
          <tbody>{data.schedules.map((row: any) => <tr key={row.id} className="border-t"><td className="px-3 py-3">{row.startTime}–{row.endTime}</td><td className="px-3 py-3 font-semibold">{row.subject}</td><td className="px-3 py-3">{row.teacherName || '-'}</td><td className="px-3 py-3">{Array.isArray(row.days) ? row.days.join(', ') : row.days}</td></tr>)}</tbody></table>
        </div>
      )}

      {tab === 'grades' && (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Subject</th><th className="px-3 py-3 text-center">Quarter</th><th className="px-3 py-3 text-center">Grade</th><th className="px-3 py-3 text-left">Remarks</th></tr></thead>
          <tbody>{data.grades.map((row: any) => <tr key={row.id} className="border-t"><td className="px-3 py-3 font-semibold">{row.subjectName}</td><td className="px-3 py-3 text-center">{row.quarter}</td><td className="px-3 py-3 text-center font-bold">{row.quarterGrade ?? '-'}</td><td className="px-3 py-3">{row.remarks || '-'}</td></tr>)}</tbody></table>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Month</th><th className="px-3 py-3 text-center">Absences</th><th className="px-3 py-3 text-center">Tardies</th><th className="px-3 py-3 text-left">Remarks</th></tr></thead>
          <tbody>{data.attendance.map((row: any, index: number) => {
            const values = Object.values(row.dailyCodes || {});
            return <tr key={`${row.monthKey}-${index}`} className="border-t"><td className="px-3 py-3 font-semibold">{row.monthKey}</td><td className="px-3 py-3 text-center">{values.filter(code => code === 'A').length}</td><td className="px-3 py-3 text-center">{values.filter(code => code === 'TL' || code === 'TC').length}</td><td className="px-3 py-3">{row.remarks || '-'}</td></tr>;
          })}</tbody></table>
        </div>
      )}
    </div>
  );
};

export default StudentPortalPage;
