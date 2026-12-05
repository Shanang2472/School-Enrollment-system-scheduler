import React, { useEffect, useState } from 'react';
import { db } from '../db';

// Roles that require a linked student or teacher record
const LINKED_ROLES = ['STUDENT', 'TEACHER', 'ADVISER'];
// Roles that can link to a student
const STUDENT_LINKED = ['STUDENT'];
// Roles that can link to a teacher record
const TEACHER_LINKED = ['TEACHER', 'ADVISER'];
// Department / standalone roles — no linked entity needed
const STANDALONE_ROLES = [
  'PRINCIPAL',
  'REGISTRAR',
  'PARENT',
  'ACCOUNTING',
  'LIBRARIAN',
  'GUIDANCE',
  'NURSE',
  'HR',
  'MAINTENANCE',
];

const ALL_ROLES = [...STUDENT_LINKED, ...TEACHER_LINKED, ...STANDALONE_ROLES];

const ROLE_LABELS: Record<string, string> = {
  STUDENT:     'Student Portal',
  TEACHER:     'Teacher Portal',
  ADVISER:     'Class Adviser',
  PRINCIPAL:   'Principal / School Admin',
  REGISTRAR:   'Registrar',
  PARENT:      'Parent / Guardian',
  ACCOUNTING:  'Accounting / Cashier',
  LIBRARIAN:   'Librarian',
  GUIDANCE:    'Guidance Counselor',
  NURSE:       'School Nurse / Clinic',
  HR:          'HR / Personnel',
  MAINTENANCE: 'Maintenance / Facilities',
};

const ROLE_COLORS: Record<string, string> = {
  STUDENT:     'bg-blue-100 text-blue-700',
  TEACHER:     'bg-indigo-100 text-indigo-700',
  ADVISER:     'bg-violet-100 text-violet-700',
  PRINCIPAL:   'bg-slate-800 text-white',
  REGISTRAR:   'bg-teal-100 text-teal-700',
  PARENT:      'bg-green-100 text-green-700',
  ACCOUNTING:  'bg-yellow-100 text-yellow-700',
  LIBRARIAN:   'bg-orange-100 text-orange-700',
  GUIDANCE:    'bg-pink-100 text-pink-700',
  NURSE:       'bg-red-100 text-red-700',
  HR:          'bg-cyan-100 text-cyan-700',
  MAINTENANCE: 'bg-stone-100 text-stone-700',
};

const AccountManagementPage: React.FC = () => {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Form state
  const [role, setRole] = useState<string>('STUDENT');
  const [linkedEntityId, setLinkedEntityId] = useState('');
  const [linkedStudentId, setLinkedStudentId] = useState(''); // for PARENT
  const [relationship, setRelationship] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  // Reset password modal
  const [resetUserId, setResetUserId] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');

  // Filter
  const [filterRole, setFilterRole] = useState('');
  const [filterSearch, setFilterSearch] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [accountRows, studentRows, teacherRows] = await Promise.all([
        db.listAccounts(),
        db.getStudents(),
        db.getTeachers(),
      ]);
      setAccounts(accountRows);
      setStudents(studentRows);
      setTeachers(teacherRows);
    } catch (e: any) {
      setError(e.message || 'Failed to load accounts');
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  // When role changes, clear linked entity fields
  const handleRoleChange = (newRole: string) => {
    setRole(newRole);
    setLinkedEntityId('');
    setLinkedStudentId('');
    setRelationship('');
  };

  const isLinkedRole   = LINKED_ROLES.includes(role);
  const isStudentRole  = STUDENT_LINKED.includes(role);
  const isTeacherRole  = TEACHER_LINKED.includes(role);
  const isParentRole   = role === 'PARENT';

  const linkedEntities = isStudentRole
    ? students
    : isTeacherRole
    ? teachers
    : [];

  const createAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(''); setSuccess('');

    if (!username.trim()) { setError('Username is required'); return; }
    if (password.length < 12) { setError('Password must be at least 12 characters'); return; }
    if (isLinkedRole && !linkedEntityId) {
      setError(`Please select the linked ${isStudentRole ? 'student' : 'teacher'} record`);
      return;
    }
    if (isParentRole && !linkedStudentId) {
      setError('Please select the child (student) to link this parent account to');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        role,
        username: username.trim().toLowerCase(),
        password,
      };
      if (isLinkedRole) {
        payload.linkedEntityId = linkedEntityId;
      }
      if (isParentRole) {
        payload.linkedStudentId = linkedStudentId;
        payload.relationship = relationship || null;
      }

      await db.createPortalAccount(payload);
      setUsername('');
      setPassword('');
      setLinkedEntityId('');
      setLinkedStudentId('');
      setRelationship('');
      setSuccess(`Account created for role: ${ROLE_LABELS[role] || role}`);
      await load();
    } catch (e: any) {
      setError(e.message || 'Failed to create account');
    }
    setSaving(false);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(''); setResetSuccess('');
    if (resetPassword.length < 12) { setResetError('Password must be at least 12 characters'); return; }
    try {
      await db.createPortalAccount({ action: 'reset_password', userId: resetUserId, password: resetPassword });
      setResetSuccess('Password reset successfully.');
      setResetPassword('');
      setResetUserId('');
    } catch (e: any) {
      setResetError(e.message || 'Failed to reset password');
    }
  };

  const filteredAccounts = accounts.filter(a => {
    if (filterRole && a.role !== filterRole) return false;
    if (filterSearch) {
      const q = filterSearch.toLowerCase();
      return a.username.toLowerCase().includes(q) || (a.role || '').toLowerCase().includes(q);
    }
    return true;
  });

  const roleCounts = ALL_ROLES.reduce((acc, r) => {
    acc[r] = accounts.filter(a => a.role === r).length;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="space-y-5 max-w-6xl mx-auto">

      {/* Summary cards */}
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
        {Object.entries(ROLE_LABELS).map(([r, label]) => (
          <button
            key={r}
            onClick={() => setFilterRole(filterRole === r ? '' : r)}
            className={`rounded-xl border p-3 text-center transition-all ${
              filterRole === r
                ? 'border-blue-400 bg-blue-50 ring-1 ring-blue-400'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <p className="text-xs text-slate-500 leading-tight truncate">{label}</p>
            <p className="text-xl font-bold text-slate-800 mt-0.5">{roleCounts[r] ?? 0}</p>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">

        {/* ── Create Account Form ─────────────────────────────── */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-800 mb-4">Create Portal Account</h2>

          <form onSubmit={createAccount} className="space-y-3">
            {/* Role Selector */}
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Account Role *</label>
              <select
                value={role}
                onChange={e => handleRoleChange(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
              >
                <optgroup label="Student & Teacher">
                  <option value="STUDENT">Student Portal</option>
                  <option value="TEACHER">Teacher Portal</option>
                  <option value="ADVISER">Class Adviser</option>
                </optgroup>
                <optgroup label="School Administration">
                  <option value="PRINCIPAL">Principal / School Admin</option>
                  <option value="REGISTRAR">Registrar</option>
                </optgroup>
                <optgroup label="Parent / Guardian">
                  <option value="PARENT">Parent / Guardian</option>
                </optgroup>
                <optgroup label="Department Portals">
                  <option value="ACCOUNTING">Accounting / Cashier</option>
                  <option value="LIBRARIAN">Librarian</option>
                  <option value="GUIDANCE">Guidance Counselor</option>
                  <option value="NURSE">School Nurse / Clinic</option>
                  <option value="HR">HR / Personnel</option>
                  <option value="MAINTENANCE">Maintenance / Facilities</option>
                </optgroup>
              </select>
            </div>

            {/* Linked Student (STUDENT role) */}
            {isStudentRole && (
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Linked Student Record *</label>
                <select
                  value={linkedEntityId}
                  onChange={e => setLinkedEntityId(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                >
                  <option value="">— Select student —</option>
                  {students.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.lastName}, {s.firstName} · {s.lrn} · {s.gradeLevel}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Linked Teacher (TEACHER / ADVISER role) */}
            {isTeacherRole && (
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Linked Teacher Record *</label>
                <select
                  value={linkedEntityId}
                  onChange={e => setLinkedEntityId(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                >
                  <option value="">— Select teacher —</option>
                  {teachers.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.employeeId}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Parent: link to child */}
            {isParentRole && (
              <>
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">Child / Student to Link *</label>
                  <select
                    value={linkedStudentId}
                    onChange={e => setLinkedStudentId(e.target.value)}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                  >
                    <option value="">— Select student —</option>
                    {students.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.lastName}, {s.firstName} · {s.lrn} · {s.gradeLevel}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-400 mt-1">
                    After account creation, additional children can be linked in the database.
                  </p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">Relationship</label>
                  <select
                    value={relationship}
                    onChange={e => setRelationship(e.target.value)}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                  >
                    <option value="">— Select —</option>
                    <option value="Mother">Mother</option>
                    <option value="Father">Father</option>
                    <option value="Guardian">Guardian</option>
                    <option value="Grandparent">Grandparent</option>
                    <option value="Sibling">Sibling (legal guardian)</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </>
            )}

            {/* Username */}
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Username *</label>
              <input
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="e.g. jdelacruz"
                autoComplete="new-password"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            {/* Password */}
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Password * <span className="font-normal text-slate-400">(min 12 characters)</span></label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Minimum 12 characters"
                  autoComplete="new-password"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(p => !p)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 4.411m0 0L21 21" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
              {password.length > 0 && (
                <div className="mt-1 flex gap-1">
                  {[4, 8, 12].map(n => (
                    <div
                      key={n}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        password.length >= n
                          ? password.length >= 12 ? 'bg-emerald-400' : 'bg-amber-400'
                          : 'bg-slate-200'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
            )}
            {success && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{success}</div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Creating…' : 'Create Account'}
            </button>
          </form>
        </div>

        {/* ── Account List ────────────────────────────────────── */}
        <div className="lg:col-span-3 space-y-3">
          {/* Filter bar */}
          <div className="flex gap-2">
            <input
              value={filterSearch}
              onChange={e => setFilterSearch(e.target.value)}
              placeholder="Search username…"
              className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
            <select
              value={filterRole}
              onChange={e => setFilterRole(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
            >
              <option value="">All roles</option>
              {ALL_ROLES.map(r => (
                <option key={r} value={r}>{ROLE_LABELS[r] || r}</option>
              ))}
            </select>
            {filterRole && (
              <button onClick={() => setFilterRole('')} className="px-3 py-2 text-xs text-slate-500 border border-slate-200 rounded-lg hover:bg-slate-50">
                Clear
              </button>
            )}
          </div>

          {/* Reset password panel */}
          {resetUserId && (
            <form onSubmit={handleResetPassword} className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
              <p className="text-xs font-semibold text-amber-800">Reset password for account: <span className="font-bold">{accounts.find(a => a.id === resetUserId)?.username}</span></p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={resetPassword}
                  onChange={e => setResetPassword(e.target.value)}
                  placeholder="New password (min 12 chars)"
                  className="flex-1 border border-amber-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-amber-400"
                />
                <button type="submit" className="px-4 py-2 bg-amber-500 text-white text-sm font-semibold rounded-lg hover:bg-amber-600">
                  Reset
                </button>
                <button type="button" onClick={() => { setResetUserId(''); setResetPassword(''); setResetError(''); setResetSuccess(''); }} className="px-4 py-2 border border-slate-200 text-sm rounded-lg hover:bg-slate-50">
                  Cancel
                </button>
              </div>
              {resetError && <p className="text-xs text-red-600">{resetError}</p>}
              {resetSuccess && <p className="text-xs text-emerald-600">{resetSuccess}</p>}
            </form>
          )}

          {/* Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {loading ? (
              <div className="text-center py-10">
                <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Username</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Role</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Linked To</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Status</th>
                    <th className="text-left px-4 py-2.5 font-medium text-slate-600">Last Login</th>
                    <th className="text-center px-4 py-2.5 font-medium text-slate-600">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAccounts.map(row => {
                    // Resolve linked record name
                    let linkedName = '—';
                    if (row.linkedEntityType === 'STUDENT') {
                      const s = students.find(s => s.id === row.linkedEntityId);
                      linkedName = s ? `${s.lastName}, ${s.firstName}` : row.linkedEntityId;
                    } else if (row.linkedEntityType === 'TEACHER') {
                      const t = teachers.find(t => t.id === row.linkedEntityId);
                      linkedName = t ? t.name : row.linkedEntityId;
                    }

                    return (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-semibold text-slate-800">{row.username}</td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${ROLE_COLORS[row.role] || 'bg-slate-100 text-slate-600'}`}>
                            {row.role}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-500 text-xs">
                          {row.linkedEntityType ? (
                            <span>
                              <span className="font-medium text-slate-600">{row.linkedEntityType}</span>
                              <span className="ml-1">{linkedName}</span>
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            row.accountStatus === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-red-100 text-red-700'
                          }`}>
                            {row.accountStatus}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-400 text-xs tabular-nums">
                          {row.lastLoginAt
                            ? new Date(row.lastLoginAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
                            : 'Never'}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <button
                            onClick={() => { setResetUserId(row.id); setResetPassword(''); setResetError(''); setResetSuccess(''); }}
                            className="text-xs text-amber-600 hover:underline font-medium"
                          >
                            Reset PW
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {!loading && filteredAccounts.length === 0 && (
              <div className="text-center py-10 text-slate-400 text-sm">
                {filterRole || filterSearch ? 'No accounts match the filter.' : 'No portal accounts created yet.'}
              </div>
            )}
          </div>

          <p className="text-xs text-slate-400 text-right">
            Showing {filteredAccounts.length} of {accounts.length} accounts
          </p>
        </div>
      </div>
    </div>
  );
};

export default AccountManagementPage;
