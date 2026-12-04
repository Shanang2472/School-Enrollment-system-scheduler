
import React, { useState, useEffect } from 'react';
import { db } from '../db';
import { Teacher, AppointmentStatus, Section } from '../types';

const TeachersPage: React.FC = () => {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingAssignmentIndex, setEditingAssignmentIndex] = useState<number | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      const [teachersData, sectionsData] = await Promise.all([
        db.getTeachers(),
        db.getSections()
      ]);
      setTeachers(teachersData);
      setSections(sectionsData);
    };
    fetchData();
  }, []);
  const [formData, setFormData] = useState<Partial<Teacher>>({
    name: '',
    employeeId: '',
    gender: 'Male',
    position: 'Teacher I',
    status: AppointmentStatus.REGULAR,
    isAdviserEligible: true,
    specialization: [],
    degree: '',
    yearsInService: 0,
    availability: []
  });

  const handleSave = async () => {
    // Validation
    const errors: string[] = [];

    if (!formData.name?.trim()) {
      errors.push('Full name is required');
    }

    if (!formData.employeeId?.trim()) {
      errors.push('Employee ID is required');
    }

    // Check for duplicate employee ID
    const existingTeacher = teachers.find(t =>
      t.employeeId === formData.employeeId && t.id !== formData.id
    );
    if (existingTeacher) {
      errors.push('Employee ID already exists');
    }

    // Validate subject assignments
    if (formData.assignments && formData.assignments.length > 0) {
      formData.assignments.forEach((assignment, index) => {
        if (!assignment.sectionId) {
          errors.push(`Assignment ${index + 1}: Section is required`);
        }
        if (!assignment.subject?.trim()) {
          errors.push(`Assignment ${index + 1}: Subject is required`);
        }
      });
    }

    if (errors.length > 0) {
      alert('Please fix the following errors:\n\n' + errors.join('\n'));
      return;
    }

    try {
      const newTeacher: Teacher = {
        id: (formData.id || Date.now().toString()) as string,
        name: formData.name.trim(),
        employeeId: formData.employeeId.trim(),
        gender: formData.gender as 'Male' | 'Female',
        position: formData.position as string,
        status: formData.status as AppointmentStatus,
        isAdviserEligible: formData.isAdviserEligible as boolean,
        specialization: formData.specialization as string[],
        degree: formData.degree as string,
        yearsInService: formData.yearsInService as number,
        availability: formData.availability || []
      };

      const updatedTeachers = formData.id
        ? teachers.map(t => t.id === formData.id ? newTeacher : t)
        : [...teachers, newTeacher];

      const savedTeachers = await db.saveTeachers(updatedTeachers);
      setTeachers(savedTeachers);

      // Handle subject assignments - save to schedules
      if (formData.assignments && formData.assignments.length > 0) {
        const currentSchedules = await db.getSchedules();
        // Find the correct teacherId from savedTeachers using employeeId
        const savedTeacher = savedTeachers.find(t => t.employeeId === newTeacher.employeeId);
        const teacherId = savedTeacher ? savedTeacher.id : newTeacher.id;

        // Delete existing schedules for this teacher
        const existingSchedules = currentSchedules.filter(s => s.teacherId === teacherId);
        for (const schedule of existingSchedules) {
          await db.deleteSchedule(schedule.id);
        }

        // Add new assignments as schedules
        const newSchedules = formData.assignments
          .filter(assignment => assignment.sectionId && assignment.subject)
          .map(assignment => ({
            id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
            sectionId: assignment.sectionId!,
            subject: assignment.subject!.trim(),
            teacherId: teacherId,
            startTime: assignment.startTime || '08:00',
            endTime: assignment.endTime || '17:00',
            days: assignment.days || ['M', 'T', 'W', 'Th', 'F']
          }));

        await db.saveSchedules(newSchedules);
      }

      setIsModalOpen(false);
      setFormData({
        isAdviserEligible: true,
        gender: 'Male',
        position: 'Teacher I',
        specialization: [],
        availability: [],
        assignments: []
      });

      alert('Teacher saved successfully!');
    } catch (error) {
      console.error('Failed to save teacher:', error);
      alert('Failed to save teacher. Please try again.');
    }
  };

  const deleteTeacher = async (id: string) => {
    if (!confirm('Are you sure? This may affect assigned sections.')) return;

    try {
      // Delete teacher from database
      await db.deleteTeacher(id);

      // Unassign teacher from sections where they are adviser
      const updatedSections = sections.map(section =>
        section.adviserId === id ? { ...section, adviserId: null, status: 'PENDING' as const } : section
      );
      setSections(updatedSections);
      await db.saveSections(updatedSections);

      // Update local teachers state
      const updatedTeachers = teachers.filter(t => t.id !== id);
      setTeachers(updatedTeachers);

    } catch (error) {
      console.error('Failed to delete teacher:', error);
      alert('Failed to delete teacher. Please try again.');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const filteredTeachers = teachers.filter(teacher =>
    teacher.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    teacher.employeeId.toLowerCase().includes(searchTerm.toLowerCase()) ||
    teacher.position.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (Array.isArray(teacher.specialization) && teacher.specialization.some(spec => spec.toLowerCase().includes(searchTerm.toLowerCase())))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <h2 className="text-xl font-bold text-gray-800">Teacher Master File (SF7)</h2>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={handlePrint}
            className="bg-white text-gray-900 border border-gray-200 px-4 py-2 rounded-xl font-semibold flex items-center space-x-2 hover:bg-gray-50 transition-colors shadow-sm text-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
            <span>Print Master File</span>
          </button>
          <button
            onClick={() => {
              setFormData({ isAdviserEligible: true, gender: 'Male', position: 'Teacher I', specialization: [], availability: [], assignments: [] });
              setIsModalOpen(true);
            }}
            className="bg-blue-600 text-white px-4 py-2 rounded-xl font-semibold flex items-center space-x-2 hover:bg-blue-700 transition-colors text-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
            <span>Add Teacher</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 no-print">
        <div className="flex items-center space-x-4">
          <div className="flex-1">
            <label className="text-sm font-bold text-gray-700">Search Teachers</label>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by name, employee ID, position, or specialization..."
              className="w-full border border-gray-200 rounded-lg p-2 mt-1 focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <div className="text-sm text-gray-500">
            {filteredTeachers.length} of {teachers.length} teachers
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden print:shadow-none print:border-none print:rounded-none">
        {/* Print Header */}
        <div className="hidden print:block text-center mb-10">
          <p className="text-[10px] uppercase font-medium text-gray-500">Republic of the Philippines</p>
          <p className="text-sm font-bold uppercase tracking-widest text-gray-900">Department of Education</p>
          <h1 className="text-xl font-black mt-4 uppercase">Teacher Master File (SF7)</h1>
          <p className="text-xs font-bold text-gray-600">School Year 2024 - 2025 • Official Personnel Registry</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left print:border print:border-black">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 print:bg-gray-100 print:text-black print:border-black">
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Employee ID</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Full Name</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Position</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Classification</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider print:text-black print:border-black">Status</th>
                <th className="px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider text-right no-print">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 print:divide-black">
              {filteredTeachers.map(teacher => (
                <tr key={teacher.id} className="hover:bg-gray-50 transition-colors print:break-inside-avoid">
                  <td className="px-6 py-4 text-sm font-medium text-blue-600 print:text-black print:border-r print:border-black">{teacher.employeeId}</td>
                  <td className="px-6 py-4 print:border-r print:border-black">
                    <div className="flex items-center space-x-3">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold no-print ${teacher.gender === 'Female' ? 'bg-pink-100 text-pink-600' : 'bg-blue-100 text-blue-600'}`}>
                        {teacher.name.charAt(0)}
                      </div>
                      <span className="text-sm font-semibold text-gray-700 print:text-black">{teacher.name}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600 print:text-black print:border-r print:border-black">{teacher.position}</td>
                  <td className="px-6 py-4 print:border-r print:border-black">
                    <span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase ${teacher.isAdviserEligible ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'} print:p-0 print:text-black`}>
                      {teacher.isAdviserEligible ? 'Adviser' : 'Non-Adviser'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500 print:text-black print:border-r print:border-black">{teacher.status}</td>
                  <td className="px-6 py-4 text-right space-x-2 no-print">
                    <button
                      onClick={async () => {
                        // Load existing assignments from schedules
                        const schedules = await db.getSchedules();
                        const teacherAssignments = schedules
                          .filter(s => s.teacherId === teacher.id)
                          .map(s => ({
                            sectionId: s.sectionId,
                            subject: s.subject,
                            startTime: s.startTime,
                            endTime: s.endTime,
                            days: s.days || ['M', 'T', 'W', 'Th', 'F']
                          }));

                        setFormData({
                          ...teacher,
                          specialization: Array.isArray(teacher.specialization) ? teacher.specialization : [],
                          availability: Array.isArray(teacher.availability) ? teacher.availability : [],
                          assignments: teacherAssignments
                        });
                        setIsModalOpen(true);
                      }}
                      className="text-blue-500 hover:text-blue-700 p-1"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                    </button>
                    <button
                      onClick={() => deleteTeacher(teacher.id)}
                      className="text-red-500 hover:text-red-700 p-1"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl overflow-y-auto max-h-[90vh] animate-in zoom-in-95 duration-300">
            <div className="flex justify-between items-center mb-6 sm:mb-8">
              <h3 className="text-xl sm:text-2xl font-black text-gray-900">{formData.id ? 'Edit Teacher Profile' : 'Add New Teacher'}</h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Basic Information Section */}
            <div className="mb-6">
              <h4 className="text-lg font-semibold text-gray-700 mb-4">Basic Information</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Employee ID *</label>
                  <input
                    type="text"
                    value={formData.employeeId}
                    onChange={e => setFormData({ ...formData, employeeId: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
                    placeholder="e.g., 102938"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Full Name *</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
                    placeholder="Juan Dela Cruz"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Gender</label>
                  <select
                    value={formData.gender}
                    onChange={e => setFormData({ ...formData, gender: e.target.value as 'Male' | 'Female' })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all appearance-none text-sm"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Position</label>
                  <select
                    value={formData.position}
                    onChange={e => setFormData({ ...formData, position: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all appearance-none text-sm"
                  >
                    <option value="Teacher I">Teacher I</option>
                    <option value="Teacher II">Teacher II</option>
                    <option value="Teacher III">Teacher III</option>
                    <option value="Master Teacher I">Master Teacher I</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Appointment Status</label>
                  <select
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value as AppointmentStatus })}
                    className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all appearance-none text-sm"
                  >
                    {Object.values(AppointmentStatus).map(status => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Eligibility</label>
                  <div className="flex items-center space-x-3 p-4 bg-gray-50 border border-gray-100 rounded-2xl">
                    <input
                      type="checkbox"
                      checked={formData.isAdviserEligible}
                      onChange={e => setFormData({ ...formData, isAdviserEligible: e.target.checked })}
                      className="w-5 h-5 text-blue-600 rounded-lg focus:ring-blue-500 border-gray-300"
                    />
                    <span className="text-sm font-bold text-gray-700">Can be assigned as Section Adviser</span>
                  </div>
                </div>
              </div>
            </div>



            {/* Subject Assignments Section */}
            <div className="mb-6">
              <h4 className="text-lg font-semibold text-gray-700 mb-4">Subject Assignments</h4>
              <div className="space-y-4">
                {(formData.assignments || []).map((assignment, index) => (
                  <div key={index} className="border border-gray-100 rounded-2xl p-4 bg-gray-50/50">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-gray-700">Section *</label>
                        <select
                          value={assignment.sectionId || ''}
                          onChange={e => {
                            const newAssignments = [...(formData.assignments || [])];
                            newAssignments[index] = { ...assignment, sectionId: e.target.value };
                            setFormData({ ...formData, assignments: newAssignments });
                          }}
                          className="w-full border border-gray-300 rounded-lg p-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors"
                        >
                          <option value="">Select Section</option>
                          {sections.map(section => (
                            <option key={section.id} value={section.id}>
                              {section.name} ({section.gradeLevel}) - {section.shift}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-gray-700">Subject *</label>
                        <input
                          type="text"
                          value={assignment.subject || ''}
                          onChange={e => {
                            const newAssignments = [...(formData.assignments || [])];
                            newAssignments[index] = { ...assignment, subject: e.target.value };
                            setFormData({ ...formData, assignments: newAssignments });
                          }}
                          className="w-full border border-gray-300 rounded-lg p-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors"
                          placeholder="e.g., Mathematics, Science"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-gray-700">Start Time</label>
                        <input
                          type="time"
                          value={assignment.startTime || '08:00'}
                          onChange={e => {
                            const newAssignments = [...(formData.assignments || [])];
                            newAssignments[index] = { ...assignment, startTime: e.target.value };
                            setFormData({ ...formData, assignments: newAssignments });
                          }}
                          className="w-full border border-gray-300 rounded-lg p-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-gray-700">End Time</label>
                        <input
                          type="time"
                          value={assignment.endTime || '17:00'}
                          onChange={e => {
                            const newAssignments = [...(formData.assignments || [])];
                            newAssignments[index] = { ...assignment, endTime: e.target.value };
                            setFormData({ ...formData, assignments: newAssignments });
                          }}
                          className="w-full border border-gray-300 rounded-lg p-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors"
                        />
                      </div>
                    </div>
                    <div className="mt-4">
                      <label className="block text-sm font-medium text-gray-700 mb-2">Days</label>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { key: 'M', label: 'Mon' },
                          { key: 'T', label: 'Tue' },
                          { key: 'W', label: 'Wed' },
                          { key: 'Th', label: 'Thu' },
                          { key: 'F', label: 'Fri' },
                          { key: 'S', label: 'Sat' },
                          { key: 'Su', label: 'Sun' }
                        ].map(day => (
                          <label key={day.key} className="flex items-center space-x-2 text-sm">
                            <input
                              type="checkbox"
                              checked={(assignment.days || []).includes(day.key)}
                              onChange={e => {
                                const currentDays = assignment.days || [];
                                const newDays = e.target.checked
                                  ? [...currentDays, day.key]
                                  : currentDays.filter(d => d !== day.key);
                                const newAssignments = [...(formData.assignments || [])];
                                newAssignments[index] = { ...assignment, days: newDays };
                                setFormData({ ...formData, assignments: newAssignments });
                              }}
                              className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                            />
                            <span className="text-gray-700">{day.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="mt-4 flex justify-end">
                      <button
                        onClick={async () => {
                          if (confirm('Are you sure you want to remove this subject assignment?')) {
                            try {
                              // If this is an existing assignment (has sectionId and subject), delete from database
                              if (assignment.sectionId && assignment.subject && formData.id) {
                                const schedules = await db.getSchedules();
                                const scheduleToDelete = schedules.find(s =>
                                  s.sectionId === assignment.sectionId &&
                                  s.subject.toLowerCase() === assignment.subject.toLowerCase() &&
                                  s.teacherId === formData.id
                                );
                                if (scheduleToDelete) {
                                  await db.deleteSchedule(scheduleToDelete.id);
                                }
                              }
                              // Remove from local formData
                              const newAssignments = (formData.assignments || []).filter((_, i) => i !== index);
                              setFormData({ ...formData, assignments: newAssignments });
                            } catch (error) {
                              console.error('Failed to delete assignment:', error);
                              alert('Failed to delete assignment. Please try again.');
                            }
                          }
                        }}
                        className="text-red-600 hover:text-red-800 p-2 rounded-lg hover:bg-red-50 transition-colors"
                        title="Remove this assignment"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
                <button
                  onClick={() => {
                    const newAssignments = [...(formData.assignments || []), { sectionId: '', subject: '', startTime: '08:00', endTime: '17:00', days: ['M', 'T', 'W', 'Th', 'F'] }];
                    setFormData({ ...formData, assignments: newAssignments });
                  }}
                  className="w-full py-4 border-2 border-dashed border-gray-200 rounded-2xl text-gray-400 font-bold hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/50 transition-all flex items-center justify-center space-x-2"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                  </svg>
                  <span>Add Subject Assignment</span>
                </button>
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
                Save Profile
              </button>
            </div>
          </div>
        </div>
      )}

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
      `}} />
    </div>
  );
};

export default TeachersPage;
