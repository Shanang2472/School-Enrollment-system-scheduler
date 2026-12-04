import React, { useState, useEffect } from 'react';
import { db } from '../db';
import { Teacher, AppointmentStatus } from '../types';

const TeachingLoadPage: React.FC = () => {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTeachers, setSelectedTeachers] = useState<Set<string>>(new Set());
  const [showDuplicates, setShowDuplicates] = useState(false);

  useEffect(() => {
    fetchTeachers();
  }, []);

  const fetchTeachers = async () => {
    try {
      const data = await db.getTeachers();
      setTeachers(data);
    } catch (error) {
      console.error('Failed to fetch teachers:', error);
    } finally {
      setLoading(false);
    }
  };

  const updateTeacherField = async (teacherId: string, field: keyof Teacher, value: any) => {
    const teacherToUpdate = teachers.find(t => t.id === teacherId);
    if (!teacherToUpdate) return;
    
    const updated = { ...teacherToUpdate, [field]: value };

    // Auto-compute full name if parts change
    if (['firstName', 'middleName', 'lastName'].includes(field)) {
      const first = field === 'firstName' ? value : updated.firstName || '';
      const middle = field === 'middleName' ? value : updated.middleName || '';
      const last = field === 'lastName' ? value : updated.lastName || '';
      updated.name = `${first} ${middle} ${last}`.trim().replace(/\s+/g, ' ');
    }
    
    // Optimistic UI update
    setTeachers(prev => prev.map(t => t.id === teacherId ? updated : t));
    
    try {
      await db.saveTeachers([updated]);
    } catch (e) {
      console.error('Failed to update teacher', e);
      // Revert if necessary, but optimistic is fine for now
    }
  };

  const handleAddTeacher = async () => {
    const newTeacher: Teacher = {
      id: `new-${Date.now()}`,
      employeeId: `EMP-${Date.now()}`,
      name: '',
      firstName: '',
      middleName: '',
      lastName: '',
      gender: 'Female',
      position: 'Teacher I',
      status: AppointmentStatus.REGULAR,
      isAdviserEligible: false,
      specialization: [],
      degree: '',
      yearsInService: 0,
      availability: []
    };
    
    try {
      // Wait for the backend to create the teacher and assign a real 't...' ID
      const saved = await db.saveTeachers([newTeacher]);
      
      if (saved && saved.length > 0) {
        // Prepend the saved teacher (which now has the real ID) to the list
        setTeachers(prev => [saved[0], ...prev]);
      } else {
        fetchTeachers();
      }
    } catch (e) {
      console.error("Failed to add new teacher", e);
    }
  };

  const toggleSelectAll = () => {
    if (selectedTeachers.size === filteredTeachers.length && filteredTeachers.length > 0) {
      setSelectedTeachers(new Set());
    } else {
      setSelectedTeachers(new Set(filteredTeachers.map(t => t.id)));
    }
  };

  const toggleSelect = (id: string) => {
    const newSelected = new Set(selectedTeachers);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedTeachers(newSelected);
  };

  const handleBulkDelete = async () => {
    if (selectedTeachers.size === 0) return;
    if (!window.confirm(`Are you sure you want to delete ${selectedTeachers.size} selected teacher(s)? This action cannot be undone.`)) return;

    // Optimistic delete
    setTeachers(prev => prev.filter(t => !selectedTeachers.has(t.id)));
    
    try {
      // Create an array of delete promises
      const deletePromises = [...selectedTeachers].map(id => db.deleteTeacher(id));
      await Promise.all(deletePromises);
      setSelectedTeachers(new Set());
    } catch (e) {
      console.error("Failed to execute bulk delete", e);
      fetchTeachers(); // Refetch to ensure consistency
    }
  };

  const handleDeleteTeacher = async (teacherId: string) => {
    if (!window.confirm("Are you sure you want to delete this teacher record? This action cannot be undone.")) return;
    
    // Optimistic delete
    setTeachers(prev => prev.filter(t => t.id !== teacherId));
    
    try {
      await db.deleteTeacher(teacherId);
    } catch (e) {
      console.error("Failed to delete teacher", e);
      // Refetch if error
      fetchTeachers();
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-400 font-bold uppercase tracking-widest">Loading Teaching Load Data...</div>;
  }

  const nameCounts = new Map<string, number>();
  teachers.forEach(t => {
    const n = t.name.trim().toLowerCase();
    nameCounts.set(n, (nameCounts.get(n) || 0) + 1);
  });

  const filteredTeachers = teachers.filter(t => {
    if (showDuplicates) {
      const n = t.name.trim().toLowerCase();
      if ((nameCounts.get(n) || 0) <= 1) return false;
    }
    return searchQuery === '' || 
      t.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
      (t.position && t.position.toLowerCase().includes(searchQuery.toLowerCase()));
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
          </div>
          <div>
            <h2 className="text-lg font-black text-gray-900 tracking-tight">Teaching Load Data</h2>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Finalization Matrix</p>
          </div>
        </div>
        
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Search teachers..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl w-full sm:w-64 text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500 transition-all text-gray-700"
            />
          </div>
          
          <button
            onClick={() => setShowDuplicates(!showDuplicates)}
            className={`px-4 py-3 rounded-2xl font-black text-sm uppercase tracking-widest flex items-center justify-center space-x-2 transition-all shadow-md active:scale-95 ${showDuplicates ? 'bg-orange-500 text-white shadow-orange-200' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
            title="Find Duplicates"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
            <span className="hidden md:inline">{showDuplicates ? 'All Records' : 'Duplicates'}</span>
          </button>

          {selectedTeachers.size > 0 && (
            <button
              onClick={handleBulkDelete}
              className="bg-red-500 text-white px-6 py-3 rounded-2xl font-black text-sm uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-red-600 transition-all shadow-xl shadow-red-200 active:scale-95 animate-in fade-in"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
              <span>Delete ({selectedTeachers.size})</span>
            </button>
          )}

          <button
            onClick={handleAddTeacher}
            className="bg-blue-600 text-white px-6 py-3 rounded-2xl font-black text-sm uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-blue-700 transition-all shadow-xl shadow-blue-200 active:scale-95"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
            <span className="hidden md:inline">Add Teacher</span>
            <span className="md:hidden">Add</span>
          </button>

          <button
            onClick={handlePrint}
            className="bg-gray-900 text-white px-6 py-3 rounded-2xl font-black text-sm uppercase tracking-widest flex items-center justify-center space-x-3 hover:bg-black transition-all shadow-xl shadow-gray-200 active:scale-95"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 00-2 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
            <span className="hidden md:inline">Print Document</span>
            <span className="md:hidden">Print</span>
          </button>
        </div>
      </div>

      <div className="bg-white border-2 border-gray-100 p-8 shadow-2xl rounded-[2.5rem] print:shadow-none print:border-none print:p-0 print:rounded-none overflow-x-auto w-full">
        <div className="min-w-[2000px]">
          <div className="text-center mb-6">
            <h2 className="text-lg font-black uppercase tracking-widest text-gray-900">Data for Teaching Load Finalization</h2>
          </div>

          <table className="w-full border-collapse border-2 border-black text-xs text-center uppercase">
            <thead>
              <tr className="bg-gray-100 font-bold">
                <th className="border border-black p-2 w-16 sticky left-0 bg-gray-100 z-20 print:static no-print">
                  <input 
                    type="checkbox" 
                    className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                    checked={selectedTeachers.size > 0 && selectedTeachers.size === filteredTeachers.length}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="border border-black p-2 w-10 sticky left-16 bg-gray-100 z-10 print:static">NO.</th>
                <th className="border border-black p-2 w-48 sticky left-24 bg-gray-100 z-10 print:static">FULL NAME</th>
                <th className="border border-black p-2 w-32">FIRST NAME</th>
                <th className="border border-black p-2 w-32">MIDDLE NAME</th>
                <th className="border border-black p-2 w-32">LAST NAME</th>
                <th className="border border-black p-2 w-24">GENDER</th>
                <th className="border border-black p-2 w-28">FUND SOURCE</th>
                <th className="border border-black p-2 w-32">POSITION</th>
                <th className="border border-black p-2 w-36">NATURE OF APPOINTMENT</th>
                <th className="border border-black p-2 w-48">DEGREE FINISHED/<br/>BACCALAUREATE</th>
                <th className="border border-black p-2 w-48">MAJOR/<br/>SPECIALIZATION</th>
                <th className="border border-black p-2 w-32">MINOR</th>
                <th className="border border-black p-2 w-48">POST-GRADUATE/<br/>DEGREE</th>
                <th className="border border-black p-2 w-48">LEARNING AREAS TAUGHT</th>
                <th className="border border-black p-2 w-32">OTHERS</th>
                <th className="border border-black p-2 w-32">ADVISERS / NON-ADVISERS</th>
                <th className="border border-black p-2 w-32">DATE OF PERMANENT<br/>APPOINTMENT</th>
                <th className="border border-black p-2 w-32">DATE OF BIRTH</th>
                <th className="border border-black p-2 w-16 no-print">ACTION</th>
              </tr>
            </thead>
            <tbody className="bg-white text-gray-900">
              {filteredTeachers.map((teacher, idx) => (
                <tr key={teacher.id} className="hover:bg-blue-50/50 print:break-inside-avoid transition-colors group">
                  <td className="border border-black p-1 bg-gray-50 group-hover:bg-blue-50/50 sticky left-0 z-20 print:hidden">
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                      checked={selectedTeachers.has(teacher.id)}
                      onChange={() => toggleSelect(teacher.id)}
                    />
                  </td>
                  <td className="border border-black p-1 font-bold bg-gray-50 group-hover:bg-blue-50/50 sticky left-16 z-10 print:static">{idx + 1}</td>
                  <td className="border border-black p-1 font-bold bg-gray-50 group-hover:bg-blue-50/50 sticky left-24 z-10 print:static shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)] print:shadow-none">
                    {teacher.name}
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.firstName || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'firstName', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.middleName || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'middleName', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.lastName || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'lastName', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <select
                      className="w-full text-center outline-none bg-transparent uppercase appearance-none"
                      value={teacher.gender}
                      onChange={(e) => updateTeacherField(teacher.id, 'gender', e.target.value)}
                    >
                      <option value="Male">MALE</option>
                      <option value="Female">FEMALE</option>
                    </select>
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.fundSource || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'fundSource', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.position || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'position', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.natureOfAppointment || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'natureOfAppointment', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.baccalaureate || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'baccalaureate', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.major || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'major', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.minor || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'minor', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.postGraduate || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'postGraduate', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.learningAreas || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'learningAreas', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.others || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'others', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <select
                      className="w-full text-center outline-none bg-transparent uppercase appearance-none"
                      value={teacher.isAdviserEligible ? 'true' : 'false'}
                      onChange={(e) => updateTeacherField(teacher.id, 'isAdviserEligible', e.target.value === 'true')}
                    >
                      <option value="true">ADVISER</option>
                      <option value="false">NON-ADVISER</option>
                    </select>
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.dateOfAppointment || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'dateOfAppointment', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1">
                    <input
                      type="text"
                      className="w-full text-center outline-none bg-transparent uppercase"
                      value={teacher.dateOfBirth || ''}
                      onChange={(e) => updateTeacherField(teacher.id, 'dateOfBirth', e.target.value)}
                    />
                  </td>
                  <td className="border border-black p-1 no-print">
                    <button
                      onClick={() => handleDeleteTeacher(teacher.id)}
                      className="w-full text-center text-red-500 hover:text-red-700 hover:bg-red-50 p-1 rounded transition-colors flex justify-center"
                      title="Delete Teacher"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  </td>
                </tr>
              ))}
              {teachers.length === 0 && (
                <tr>
                  <td colSpan={19} className="border border-black p-12 text-gray-400 font-bold tracking-widest">No teacher records found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { 
            size: legal landscape; 
            margin: 0.25in; 
          }
          html, body {
            height: auto !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #root, #root > div, main {
            height: auto !important;
            overflow: visible !important;
            display: block !important;
            position: static !important;
          }
          .no-print { display: none !important; }
          table { border-collapse: collapse !important; }
          td, th { border-color: black !important; color: black !important; }
          .bg-gray-50 { background-color: #f9fafb !important; }
          .bg-gray-100 { background-color: #f3f4f6 !important; }
          input, select {
            border: none !important;
            appearance: none !important;
            -webkit-appearance: none !important;
            -moz-appearance: none !important;
          }
        }
      `}} />
    </div>
  );
};

export default TeachingLoadPage;
