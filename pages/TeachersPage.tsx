import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db';
import { Teacher, AppointmentStatus, Section } from '../types';
import DataTable, { DataTableColumn } from '../components/DataTable';
import { EnterpriseModal, KpiStrip, StatusBadge } from '../components/EnterpriseUI';

type TeacherAssignmentForm = {
  sectionId?: string;
  subject?: string;
  startTime?: string;
  endTime?: string;
  days?: string[];
};

type TeacherFormState = Partial<Teacher> & {
  assignments?: TeacherAssignmentForm[];
};

const TeachersPage: React.FC = () => {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterEligibility, setFilterEligibility] = useState<'ALL' | 'ADVISER' | 'NON_ADVISER'>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');

  const [formData, setFormData] = useState<TeacherFormState>({
    name: '',
    employeeId: '',
    gender: 'Male',
    position: 'Teacher I',
    status: AppointmentStatus.REGULAR,
    isAdviserEligible: true,
    specialization: [],
    degree: '',
    yearsInService: 0,
    availability: [],
    assignments: [],
  });

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [teachersData, sectionsData] = await Promise.all([
          db.getTeachers(),
          db.getSections(),
        ]);
        setTeachers(teachersData);
        setSections(sectionsData);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const kpi = useMemo(() => {
    const adviserEligible = teachers.filter(t => t.isAdviserEligible).length;
    const regular = teachers.filter(t => t.status === AppointmentStatus.REGULAR).length;
    const assignedAdvisers = new Set(sections.filter(s => s.adviserId).map(s => s.adviserId)).size;
    return {
      total: teachers.length,
      adviserEligible,
      nonAdviser: teachers.length - adviserEligible,
      regular,
      assignedAdvisers,
    };
  }, [teachers, sections]);

  const filteredTeachers = useMemo(() => {
    return teachers.filter(t => {
      const eligMatch =
        filterEligibility === 'ALL' ||
        (filterEligibility === 'ADVISER' && t.isAdviserEligible) ||
        (filterEligibility === 'NON_ADVISER' && !t.isAdviserEligible);
      const statusMatch = filterStatus === 'ALL' || t.status === filterStatus;
      return eligMatch && statusMatch;
    });
  }, [teachers, filterEligibility, filterStatus]);

  const handleSave = async () => {
    const errors: string[] = [];
    if (!formData.name?.trim()) errors.push('Full name is required');
    if (!formData.employeeId?.trim()) errors.push('Employee ID is required');

    const existingTeacher = teachers.find(
      t => t.employeeId === formData.employeeId && t.id !== formData.id
    );
    if (existingTeacher) errors.push('Employee ID already exists');

    if (formData.assignments && formData.assignments.length > 0) {
      formData.assignments.forEach((assignment, index) => {
        if (!assignment.sectionId) errors.push(`Assignment ${index + 1}: Section is required`);
        if (!assignment.subject?.trim()) errors.push(`Assignment ${index + 1}: Subject is required`);
      });
    }

    if (errors.length > 0) {
      alert('Please fix the following errors:\n\n' + errors.join('\n'));
      return;
    }

    try {
      const newTeacher: Teacher = {
        id: (formData.id || Date.now().toString()) as string,
        name: formData.name!.trim(),
        employeeId: formData.employeeId!.trim(),
        gender: (formData.gender || 'Male') as 'Male' | 'Female',
        position: formData.position || 'Teacher I',
        status: (formData.status || AppointmentStatus.REGULAR) as AppointmentStatus,
        isAdviserEligible: !!formData.isAdviserEligible,
        specialization: formData.specialization || [],
        degree: formData.degree || '',
        yearsInService: formData.yearsInService || 0,
        availability: formData.availability || [],
      };

      const updatedTeachers = formData.id
        ? teachers.map(t => (t.id === formData.id ? newTeacher : t))
        : [...teachers, newTeacher];

      const savedTeachers = await db.saveTeachers(updatedTeachers);
      setTeachers(savedTeachers);

      if (formData.assignments && formData.assignments.length > 0) {
        const currentSchedules = await db.getSchedules();
        const savedTeacher = savedTeachers.find(t => t.employeeId === newTeacher.employeeId);
        const teacherId = savedTeacher ? savedTeacher.id : newTeacher.id;

        const existingSchedules = currentSchedules.filter(s => s.teacherId === teacherId);
        for (const schedule of existingSchedules) {
          await db.deleteSchedule(schedule.id);
        }

        const newSchedules = formData.assignments
          .filter(assignment => assignment.sectionId && assignment.subject)
          .map(assignment => ({
            id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
            sectionId: assignment.sectionId!,
            subject: assignment.subject!.trim(),
            teacherId,
            schoolYear: '',
            startTime: assignment.startTime || '08:00',
            endTime: assignment.endTime || '17:00',
            days: assignment.days || ['M', 'T', 'W', 'Th', 'F'],
          }));

        await db.saveSchedules(newSchedules as any);
      }

      setIsModalOpen(false);
      alert('Teacher saved successfully!');
    } catch (error) {
      console.error('Failed to save teacher:', error);
      alert('Failed to save teacher. Please try again.');
    }
  };

  const deleteTeacher = async (id: string) => {
    if (!confirm('Are you sure? This may affect assigned sections.')) return;
    try {
      await db.deleteTeacher(id);
      const updatedSections = sections.map(section =>
        section.adviserId === id ? { ...section, adviserId: null, status: 'PENDING' as const } : section
      );
      setSections(updatedSections);
      await db.saveSections(updatedSections);
      setTeachers(prev => prev.filter(t => t.id !== id));
    } catch (error) {
      console.error('Failed to delete teacher:', error);
      alert('Failed to delete teacher. Please try again.');
    }
  };

  const openEditTeacher = async (teacher: Teacher) => {
    const schedules = await db.getSchedules();
    const teacherAssignments = schedules
      .filter(s => s.teacherId === teacher.id)
      .map(s => ({
        sectionId: s.sectionId,
        subject: s.subject,
        startTime: s.startTime,
        endTime: s.endTime,
        days: s.days || ['M', 'T', 'W', 'Th', 'F'],
      }));

    setFormData({
      ...teacher,
      specialization: Array.isArray(teacher.specialization) ? teacher.specialization : [],
      availability: Array.isArray(teacher.availability) ? teacher.availability : [],
      assignments: teacherAssignments,
    });
    setIsModalOpen(true);
  };

  const columns: DataTableColumn<Teacher>[] = [
    {
      id: 'employeeId',
      header: 'Employee ID',
      sortValue: t => t.employeeId,
      cell: t => <span className="font-mono text-[11px] font-semibold text-blue-700 tabular-nums">{t.employeeId}</span>,
    },
    {
      id: 'name',
      header: 'Full Name',
      sortValue: t => t.name,
      cell: t => (
        <div className="flex items-center gap-2">
          <span
            className={`w-6 h-6 rounded flex items-center justify-center text-[11px] font-bold flex-shrink-0 no-print ${
              t.gender === 'Female' ? 'bg-rose-50 text-rose-700' : 'bg-blue-50 text-blue-700'
            }`}
          >
            {t.name.charAt(0)}
          </span>
          <span className="font-semibold text-slate-900">{t.name}</span>
        </div>
      ),
    },
    {
      id: 'gender',
      header: 'Sex',
      align: 'center',
      sortValue: t => t.gender,
      cell: t => <span className="text-slate-600">{t.gender === 'Male' ? 'M' : 'F'}</span>,
    },
    {
      id: 'position',
      header: 'Position',
      sortValue: t => t.position,
      cell: t => <span className="font-medium text-slate-700">{t.position}</span>,
    },
    {
      id: 'classification',
      header: 'Classification',
      align: 'center',
      sortValue: t => (t.isAdviserEligible ? 'Adviser' : 'Non-Adviser'),
      cell: t => (
        <StatusBadge tone={t.isAdviserEligible ? 'green' : 'gray'} dot>
          {t.isAdviserEligible ? 'Adviser Eligible' : 'Non-Adviser'}
        </StatusBadge>
      ),
    },
    {
      id: 'status',
      header: 'Appointment',
      sortValue: t => t.status,
      cell: t => <StatusBadge tone="indigo">{t.status}</StatusBadge>,
    },
    {
      id: 'learningAreas',
      header: 'Specialization / Areas',
      defaultHidden: false,
      sortValue: t => t.learningAreas || (Array.isArray(t.specialization) ? t.specialization.join(', ') : ''),
      cell: t => (
        <span className="text-[11px] text-slate-600 truncate max-w-[200px] block">
          {t.learningAreas || (Array.isArray(t.specialization) && t.specialization.length > 0 ? t.specialization.join(', ') : '—')}
        </span>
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
      cell: t => (
        <div className="flex items-center justify-end gap-1">
          <button
            onClick={() => openEditTeacher(t)}
            className="px-2 py-1 rounded text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
          >
            Edit
          </button>
          <button
            onClick={() => deleteTeacher(t.id)}
            className="px-2 py-1 rounded text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <KpiStrip
        items={[
          { label: 'Total Personnel', value: kpi.total, sub: 'Master file', tone: 'blue' },
          { label: 'Adviser Eligible', value: kpi.adviserEligible, sub: `${kpi.assignedAdvisers} currently assigned`, tone: 'emerald' },
          { label: 'Non-Advisers', value: kpi.nonAdviser, sub: 'Subject specialists', tone: 'neutral' },
          { label: 'Regular Permanent', value: kpi.regular, sub: 'Plantilla items', tone: 'indigo' },
        ]}
      />

      {/* Print Header */}
      <div className="hidden print:block text-center mb-8">
        <p className="text-[10px] uppercase font-medium text-gray-500">Republic of the Philippines</p>
        <p className="text-sm font-bold uppercase tracking-widest text-gray-900">Department of Education</p>
        <h1 className="text-xl font-black mt-3 uppercase">Teacher Master File (SF7)</h1>
        <p className="text-xs font-bold text-gray-600">Official Personnel Registry</p>
      </div>

      {loading ? (
        <div className="enterprise-panel p-12 text-center text-xs text-slate-400">Loading faculty master file…</div>
      ) : (
        <DataTable
          title="Teacher Master File (SF7)"
          subtitle="Personnel directory, appointment status & advisory eligibility"
          data={filteredTeachers}
          columns={columns}
          getRowId={t => t.id}
          searchPlaceholder="Search name, employee ID, position, or specialization..."
          searchQuery={searchTerm}
          onSearchChange={setSearchTerm}
          searchFilter={(t, q) =>
            t.name.toLowerCase().includes(q) ||
            t.employeeId.toLowerCase().includes(q) ||
            t.position.toLowerCase().includes(q) ||
            (t.learningAreas || '').toLowerCase().includes(q) ||
            (Array.isArray(t.specialization) && t.specialization.some(s => s.toLowerCase().includes(q)))
          }
          toolbarLeft={
            <>
              <select
                value={filterEligibility}
                onChange={e => setFilterEligibility(e.target.value as any)}
                className="enterprise-select"
              >
                <option value="ALL">All Classifications</option>
                <option value="ADVISER">Adviser Eligible</option>
                <option value="NON_ADVISER">Non-Adviser</option>
              </select>
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="enterprise-select"
              >
                <option value="ALL">All Appointments</option>
                {Object.values(AppointmentStatus).map(st => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </>
          }
          toolbarRight={
            <>
              <button onClick={() => window.print()} className="btn-ghost">Print Master File</button>
              <button
                onClick={() => {
                  setFormData({
                    name: '',
                    employeeId: '',
                    gender: 'Male',
                    position: 'Teacher I',
                    status: AppointmentStatus.REGULAR,
                    isAdviserEligible: true,
                    specialization: [],
                    degree: '',
                    yearsInService: 0,
                    availability: [],
                    assignments: [],
                  });
                  setIsModalOpen(true);
                }}
                className="btn-primary"
              >
                + Add Teacher
              </button>
            </>
          }
          onResetFilters={() => {
            setSearchTerm('');
            setFilterEligibility('ALL');
            setFilterStatus('ALL');
          }}
          csvFilename="Teachers_SF7_Master.csv"
          defaultSort={{ id: 'name', dir: 'asc' }}
        />
      )}

      {/* Print Signatories */}
      <div className="hidden print:grid grid-cols-2 gap-20 mt-16 px-4">
        <div className="text-center">
          <div className="border-b border-black h-8 mb-2" />
          <p className="text-[10px] font-black uppercase">Prepared By: School Registrar</p>
        </div>
        <div className="text-center">
          <div className="border-b border-black h-8 mb-2" />
          <p className="text-[10px] font-black uppercase">Noted By: School Principal</p>
        </div>
      </div>

      {/* Add / Edit Teacher Modal */}
      <EnterpriseModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={formData.id ? 'Edit Teacher Profile' : 'Add New Teacher'}
        subtitle="Staff Registry & Teaching Load Assignments"
        size="xl"
        footer={
          <>
            <button onClick={() => setIsModalOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={handleSave} className="btn-primary">Save Profile</button>
          </>
        }
      >
        <div className="space-y-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 border-b border-slate-200 pb-1 mb-3">
              Basic Information
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="enterprise-label">Employee ID *</label>
                <input
                  type="text"
                  value={formData.employeeId || ''}
                  onChange={e => setFormData({ ...formData, employeeId: e.target.value })}
                  className="enterprise-input font-mono"
                  placeholder="e.g., 102938"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="enterprise-label">Full Name *</label>
                <input
                  type="text"
                  value={formData.name || ''}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  className="enterprise-input"
                  placeholder="Juan Dela Cruz"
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
                <label className="enterprise-label">Position</label>
                <select
                  value={formData.position}
                  onChange={e => setFormData({ ...formData, position: e.target.value })}
                  className="enterprise-input"
                >
                  <option value="Teacher I">Teacher I</option>
                  <option value="Teacher II">Teacher II</option>
                  <option value="Teacher III">Teacher III</option>
                  <option value="Master Teacher I">Master Teacher I</option>
                </select>
              </div>
              <div>
                <label className="enterprise-label">Appointment Status</label>
                <select
                  value={formData.status}
                  onChange={e => setFormData({ ...formData, status: e.target.value as AppointmentStatus })}
                  className="enterprise-input"
                >
                  {Object.values(AppointmentStatus).map(status => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={formData.isAdviserEligible}
                    onChange={e => setFormData({ ...formData, isAdviserEligible: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Eligible to be assigned as Section Adviser</span>
                </label>
              </div>
            </div>
          </div>

          {/* Subject Assignments Table */}
          <div>
            <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 mb-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Subject Assignments ({(formData.assignments || []).length})
              </p>
              <button
                type="button"
                onClick={() => {
                  const newAssignments = [
                    ...(formData.assignments || []),
                    { sectionId: '', subject: '', startTime: '08:00', endTime: '17:00', days: ['M', 'T', 'W', 'Th', 'F'] },
                  ];
                  setFormData({ ...formData, assignments: newAssignments });
                }}
                className="btn-ghost py-1 px-2.5 text-[11px]"
              >
                + Add Assignment
              </button>
            </div>

            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[640px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="p-2">Section *</th>
                    <th className="p-2">Subject *</th>
                    <th className="p-2 w-28">Start</th>
                    <th className="p-2 w-28">End</th>
                    <th className="p-2">Days</th>
                    <th className="p-2 w-12 text-right">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(formData.assignments || []).map((assignment, index) => (
                    <tr key={index}>
                      <td className="p-1.5">
                        <select
                          value={assignment.sectionId || ''}
                          onChange={e => {
                            const next = [...(formData.assignments || [])];
                            next[index] = { ...assignment, sectionId: e.target.value };
                            setFormData({ ...formData, assignments: next });
                          }}
                          className="enterprise-input py-1"
                        >
                          <option value="">Select Section</option>
                          {sections.map(section => (
                            <option key={section.id} value={section.id}>
                              {section.name} ({section.gradeLevel}) - {section.shift}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={assignment.subject || ''}
                          onChange={e => {
                            const next = [...(formData.assignments || [])];
                            next[index] = { ...assignment, subject: e.target.value };
                            setFormData({ ...formData, assignments: next });
                          }}
                          placeholder="Mathematics"
                          className="enterprise-input py-1"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="time"
                          value={assignment.startTime || '08:00'}
                          onChange={e => {
                            const next = [...(formData.assignments || [])];
                            next[index] = { ...assignment, startTime: e.target.value };
                            setFormData({ ...formData, assignments: next });
                          }}
                          className="enterprise-input py-1"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="time"
                          value={assignment.endTime || '17:00'}
                          onChange={e => {
                            const next = [...(formData.assignments || [])];
                            next[index] = { ...assignment, endTime: e.target.value };
                            setFormData({ ...formData, assignments: next });
                          }}
                          className="enterprise-input py-1"
                        />
                      </td>
                      <td className="p-1.5">
                        <div className="flex flex-wrap gap-1">
                          {['M', 'T', 'W', 'Th', 'F', 'S'].map(day => {
                            const active = (assignment.days || []).includes(day);
                            return (
                              <button
                                key={day}
                                type="button"
                                onClick={() => {
                                  const curr = assignment.days || [];
                                  const nextDays = active ? curr.filter(d => d !== day) : [...curr, day];
                                  const next = [...(formData.assignments || [])];
                                  next[index] = { ...assignment, days: nextDays };
                                  setFormData({ ...formData, assignments: next });
                                }}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                  active
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                {day}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="p-1.5 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm('Remove this subject assignment?')) return;
                            try {
                              if (assignment.sectionId && assignment.subject && formData.id) {
                                const schedules = await db.getSchedules();
                                const scheduleToDelete = schedules.find(
                                  s =>
                                    s.sectionId === assignment.sectionId &&
                                    s.subject.toLowerCase() === assignment.subject!.toLowerCase() &&
                                    s.teacherId === formData.id
                                );
                                if (scheduleToDelete) await db.deleteSchedule(scheduleToDelete.id);
                              }
                              const next = (formData.assignments || []).filter((_, i) => i !== index);
                              setFormData({ ...formData, assignments: next });
                            } catch (error) {
                              console.error('Failed to delete assignment:', error);
                              alert('Failed to delete assignment.');
                            }
                          }}
                          className="text-rose-600 hover:text-rose-800 px-1.5 py-1 text-[11px] font-semibold"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                  {(!formData.assignments || formData.assignments.length === 0) && (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400">
                        No subject assignments added yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </EnterpriseModal>

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { size: portrait; margin: 0.5in; }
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

export default TeachersPage;
