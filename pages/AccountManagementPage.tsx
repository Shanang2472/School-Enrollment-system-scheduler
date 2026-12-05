import React, { useEffect, useState } from 'react';
import { db } from '../db';

const AccountManagementPage: React.FC = () => {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [role, setRole] = useState<'STUDENT' | 'TEACHER'>('STUDENT');
  const [linkedEntityId, setLinkedEntityId] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => {
    try {
      const [accountRows, studentRows, teacherRows] = await Promise.all([db.listAccounts(), db.getStudents(), db.getTeachers()]);
      setAccounts(accountRows); setStudents(studentRows); setTeachers(teacherRows);
    } catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Failed to load accounts'); }
  };
  useEffect(() => { load(); }, []);

  const entities = role === 'STUDENT' ? students : teachers;
  const createAccount = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setSuccess('');
    try {
      await db.createPortalAccount({ role, linkedEntityId, username, password });
      setUsername(''); setPassword(''); setLinkedEntityId('');
      setSuccess('Portal account created.');
      await load();
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Failed to create account'); }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={createAccount} className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <label className="text-xs font-bold text-slate-600">Account role<select className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" value={role} onChange={e => { setRole(e.target.value as 'STUDENT' | 'TEACHER'); setLinkedEntityId(''); }}><option value="STUDENT">Student</option><option value="TEACHER">Teacher</option></select></label>
        <label className="text-xs font-bold text-slate-600">Linked record<select className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" value={linkedEntityId} onChange={e => setLinkedEntityId(e.target.value)}><option value="">Select {role.toLowerCase()}</option>{entities.map(item => <option key={item.id} value={item.id}>{role === 'STUDENT' ? `${item.lastName}, ${item.firstName} · ${item.lrn}` : `${item.name} · ${item.employeeId}`}</option>)}</select></label>
        <label className="text-xs font-bold text-slate-600">Username<input className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" value={username} onChange={e => setUsername(e.target.value)} /></label>
        <label className="text-xs font-bold text-slate-600">Password<input type="password" className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" value={password} onChange={e => setPassword(e.target.value)} placeholder="Minimum 12 characters" /></label>
        <button type="submit" className="md:col-start-4 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold">Create Account</button>
      </form>
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
      {success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{success}</div>}
      <div className="overflow-auto rounded-xl border border-slate-200 bg-white"><table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3 text-left">Username</th><th className="px-3 py-3 text-left">Role</th><th className="px-3 py-3 text-left">Linked Record</th><th className="px-3 py-3 text-left">Status</th><th className="px-3 py-3 text-left">Last Login</th></tr></thead><tbody>{accounts.map(row => <tr key={row.id} className="border-t"><td className="px-3 py-3 font-semibold">{row.username}</td><td className="px-3 py-3">{row.role}</td><td className="px-3 py-3">{row.linkedEntityType || '-'} · {row.linkedEntityId || '-'}</td><td className="px-3 py-3">{row.accountStatus}</td><td className="px-3 py-3">{row.lastLoginAt || '-'}</td></tr>)}</tbody></table></div>
    </div>
  );
};

export default AccountManagementPage;
