
import React, { useState, useMemo, useEffect } from 'react';
import { db } from '../db';
import { GradeLevel, Section, Student, Teacher } from '../types';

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

  useEffect(() => {
    const fetchData = async () => {
      const [teachersData, studentsData, sectionsData, settingsData] = await Promise.all([
        db.getTeachers(),
        db.getStudents(currentSchoolYear),
        db.getSections(currentSchoolYear),
        db.getSettings()
      ]);
      setTeachers(teachersData);
      setStudents(studentsData.filter(s => s.enrollmentStatus === 'ENROLLED'));
      setSections(sectionsData);
      setSettings(settingsData);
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
    return sections.map(section => {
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
        occupancyRate: Math.round((sectionStudents.length / section.capacity) * 100)
      };
    }).filter(item => {
      const matchesGrade = filterGrade === 'ALL' || item.gradeLevel === filterGrade;
      const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.adviserName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.room.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesGrade && matchesSearch;
    }).sort((a, b) => {
      return a.gradeLevel.localeCompare(b.gradeLevel) || a.name.localeCompare(b.name);
    });
  }, [sections, teachers, students, filterGrade, searchQuery]);

  const handlePrint = () => {
    window.print();
  };

  const openPreview = (section: any) => {
    setSelectedProfileSection(section);
    setIsProfileOpen(true);
  };

  const getSectionStudents = (sectionId: string) => {
    return students.filter(s => s.sectionId === sectionId)
      .sort((a, b) => a.lastName.localeCompare(b.lastName));
  };

  const handleExportCSV = () => {
    const headers = [
      "Grade Level",
      "Section Name",
      "Adviser Name",
      "Adviser Position",
      "Room",
      "Shift",
      "Total Students",
      "Male",
      "Female",
      "Occupancy Rate (%)"
    ];

    const rows = classList.map(item => [
      item.gradeLevel,
      item.name,
      item.adviserName,
      item.adviserPosition || 'N/A',
      item.room || 'N/A',
      item.shift,
      item.totalStudents.toString(),
      item.maleCount.toString(),
      item.femaleCount.toString(),
      `${item.occupancyRate}%`
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Master_Class_List_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 no-print bg-white p-5 lg:p-6 rounded-3xl border border-gray-100 shadow-sm transition-all hover:shadow-md">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 flex-1">
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            </span>
            <input
              type="text"
              placeholder="Search section, adviser, or room..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm font-medium"
            />
          </div>
          <select
            value={filterGrade}
            onChange={e => setFilterGrade(e.target.value)}
            className="border border-gray-200 rounded-2xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 text-sm font-bold text-gray-700 appearance-none"
          >
            <option value="ALL">All Grade Levels</option>
            {Object.values(GradeLevel).map(gl => (
              <option key={gl} value={gl}>{gl}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleExportCSV}
            className="flex-1 sm:flex-none bg-white text-gray-700 border border-gray-200 px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center space-x-3 hover:bg-gray-50 transition-all shadow-sm active:scale-95 group"
          >
            <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
            <span>Export CSV</span>
          </button>
          <button
            onClick={handlePrint}
            className="flex-1 sm:flex-none bg-gray-900 text-white px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center space-x-3 hover:bg-black transition-all shadow-xl shadow-gray-900/10 active:scale-95 group"
          >
            <svg className="w-5 h-5 transition-transform group-hover:-translate-y-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
            <span>Print List</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-2xl shadow-gray-200/50 border border-gray-100 overflow-hidden print:shadow-none print:border-none print:rounded-none">
        <div className="p-6 lg:p-10 border-b border-gray-50 flex flex-col xl:flex-row justify-between items-start xl:items-end gap-6 no-print">
          <div>
            <h2 className="text-3xl font-black text-gray-900 tracking-tight italic">Master Class Registry</h2>
            <p className="text-gray-400 text-xs font-bold uppercase tracking-[0.2em] mt-1">SY {schoolYear} Enrollment Data</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center space-x-2 bg-indigo-50 px-4 py-1.5 rounded-full border border-indigo-100">
              <div className="w-2 h-2 rounded-full bg-indigo-600"></div>
              <span className="text-[10px] font-black text-indigo-700 uppercase tracking-tighter">Ready</span>
            </div>
            <div className="flex items-center space-x-2 bg-amber-50 px-4 py-1.5 rounded-full border border-amber-100">
              <div className="w-2 h-2 rounded-full bg-amber-600 animate-pulse"></div>
              <span className="text-[10px] font-black text-amber-700 uppercase tracking-tighter">Needs Adviser</span>
            </div>
            <span className="text-xs font-black text-blue-600 bg-blue-50 px-4 py-1.5 rounded-full ring-1 ring-blue-100 uppercase tracking-tighter">
              {classList.length} Sections
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/50 text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] border-b border-gray-100">
                <th className="px-8 py-6 border-r border-gray-50">Grade & Section</th>
                <th className="px-8 py-6 border-r border-gray-50">Adviser Assignment</th>
                <th className="px-8 py-6 border-r border-gray-50">Assignment Status</th>
                <th className="px-8 py-6 border-r border-gray-50 text-center">Enrolled Count</th>
                <th className="px-8 py-6 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {classList.map((item) => {
                const hasAdviser = !!item.adviserId;
                return (
                  <tr
                    key={item.id}
                    className={`hover:bg-gray-50 transition-colors group relative border-l-4 ${hasAdviser ? 'border-l-indigo-600' : 'border-l-amber-500 bg-amber-50/20'
                      }`}
                  >
                    <td className="px-8 py-6">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-black text-blue-600 uppercase tracking-tighter mb-1">{item.gradeLevel}</span>
                        <div className="flex items-center space-x-2">
                          <span className="text-base font-black text-gray-800">{item.name}</span>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest bg-gray-100 px-2 py-0.5 rounded-md">{item.room || 'TBD'}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-8 py-6">
                      <div className="flex items-center space-x-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black transition-transform group-hover:scale-110 ${hasAdviser ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-200' : 'bg-amber-100 text-amber-600'}`}>
                          {hasAdviser ? item.adviserName.charAt(0) : (
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                          )}
                        </div>
                        <div>
                          <p className={`text-sm font-black tracking-tight ${hasAdviser ? 'text-gray-800' : 'text-amber-700 italic'}`}>
                            {item.adviserName}
                          </p>
                          <p className="text-[10px] font-black uppercase tracking-tighter text-gray-400">
                            {item.adviserPosition || (hasAdviser ? 'N/A' : 'Assignment Pending')}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-8 py-6">
                      <div className="flex items-center">
                        {hasAdviser ? (
                          <span className="inline-flex items-center space-x-2 bg-indigo-50 text-indigo-700 text-[10px] font-black px-3 py-1.5 rounded-full border border-indigo-100 uppercase tracking-widest shadow-sm">
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" /></svg>
                            <span>Finalized</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center space-x-2 bg-amber-100 text-amber-800 text-[10px] font-black px-3 py-1.5 rounded-full border border-amber-200 uppercase tracking-widest shadow-sm animate-pulse">
                            <div className="w-1.5 h-1.5 bg-amber-600 rounded-full"></div>
                            <span>Unassigned</span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-8 py-6">
                      <div className="flex flex-col items-center">
                        <div className="flex items-center space-x-2">
                          <span className="text-base font-black text-gray-900">{item.totalStudents}</span>
                          <span className="text-[10px] font-black text-gray-400 uppercase tracking-tighter">Students</span>
                        </div>
                        <div className="flex items-center space-x-3 text-[10px] font-black mt-1 uppercase tracking-widest">
                          <span className="text-blue-500">M: {item.maleCount}</span>
                          <span className="text-pink-500">F: {item.femaleCount}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-8 py-6 text-center">
                      <button
                        onClick={() => openPreview(item)}
                        className={`inline-flex items-center space-x-2 px-6 py-2.5 rounded-xl transition-all shadow-lg active:scale-95 group/btn ${hasAdviser ? 'bg-blue-600 text-white shadow-blue-500/20 hover:bg-blue-700' : 'bg-gray-900 text-white shadow-gray-900/20 hover:bg-black'
                          }`}
                      >
                        <svg className="w-4 h-4 transition-transform group-hover/btn:scale-125" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                        <span className="text-xs font-black uppercase tracking-widest">Preview Form</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
              {classList.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-8 py-20 text-center text-gray-400 font-bold italic">
                    No matching class records found in the current registry.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="p-8 bg-gray-50 border-t border-gray-100 no-print flex items-center justify-between">
          <p className="text-[9px] text-gray-400 font-black uppercase tracking-[0.4em] italic">
            Secure Operational Registry • SY {schoolYear}
          </p>
          <div className="flex items-center space-x-2">
            <span className="text-[10px] font-black text-gray-300 uppercase tracking-widest">Data Integrity Check</span>
            <div className="w-2 h-2 rounded-full bg-emerald-400"></div>
          </div>
        </div>
      </div>

      {/* Section Registry Preview Modal - Exact SF7/Advisory Format */}
      {isProfileOpen && selectedProfileSection && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-md z-[100] overflow-y-auto p-4 md:p-8 print:p-0 flex justify-center">
          <div className="max-w-4xl w-full space-y-8 animate-in zoom-in-95 duration-300">
            {/* Modal Controls */}
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4 no-print sticky top-0 bg-white/95 backdrop-blur-md py-4 border-b border-gray-100 mb-4 px-6 rounded-3xl z-10 shadow-xl border border-white/20">
              <button
                onClick={() => setIsProfileOpen(false)}
                className="flex items-center space-x-2 text-gray-500 font-bold hover:text-black transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
                <span>Back to List</span>
              </button>
              <div className="flex items-center space-x-4">
                <button
                  onClick={() => window.print()}
                  className="flex-1 sm:flex-none bg-blue-600 text-white px-8 py-3 rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl shadow-blue-600/20 hover:bg-blue-700 transition-all active:scale-95 flex items-center justify-center space-x-2"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                  <span>Print Formal Registry</span>
                </button>
              </div>
            </div>

            {/* FORMAL DOCUMENT START (A4 portrait style) */}
            <div className="bg-white p-[1in] print:p-0 shadow-[0_40px_100px_-20px_rgba(0,0,0,0.3)] print:shadow-none print:border-none mx-auto w-full min-h-[11.69in] flex flex-col">
              {/* Formal Letterhead */}
              <div className="text-center mb-10 border-b-2 border-gray-900 pb-6 print:pb-4">
                <p className="text-[11px] uppercase font-bold text-gray-500 tracking-[0.2em] mb-1">{govName}</p>
                <p className="text-[16px] font-black uppercase tracking-[0.1em] text-gray-900">{deptName}</p>
                <p className="text-[11px] font-bold mt-1 text-gray-600 uppercase tracking-widest">{region}</p>
                <p className="text-[11px] font-bold text-gray-600 uppercase tracking-widest">{division}</p>

                <div className="mt-8 relative">
                  <h2 className="text-3xl font-black uppercase tracking-tight text-gray-900 leading-none italic">{sf7Title}</h2>
                  <div className="w-24 h-1 bg-blue-600 mx-auto mt-4 rounded-full"></div>
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-[0.4em] mt-3">School Personnel Assignment & Advisory Profile</p>
                </div>
              </div>

              {/* Section Summary Header Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-0 mb-6 border-2 border-gray-900 print:border-gray-900 overflow-hidden rounded-2xl print:rounded-none">
                <div className="border-r-2 border-b-2 lg:border-b-0 border-gray-900 p-4 bg-gray-50 print:bg-white text-center">
                  <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Grade Level</p>
                  <p className="font-black text-gray-800 text-lg uppercase leading-none">{selectedProfileSection.gradeLevel}</p>
                </div>
                <div className="border-r-0 lg:border-r-2 border-b-2 lg:border-b-0 border-gray-900 p-4 text-center">
                  <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Section Name</p>
                  <p className="font-black text-gray-800 text-lg uppercase italic leading-none">{selectedProfileSection.name}</p>
                </div>
                <div className="border-r-2 border-gray-900 p-4 bg-gray-50 print:bg-white text-center">
                  <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Shift / Time</p>
                  <p className="font-black text-gray-800 text-lg uppercase leading-none">{selectedProfileSection.shift} Shift</p>
                </div>
                <div className="p-4 text-center">
                  <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Room Assignment</p>
                  <p className="font-black text-gray-800 text-lg uppercase leading-none">{selectedProfileSection.room}</p>
                </div>
              </div>

              {/* Adviser Box */}
              <div className="mb-6 p-6 border-2 border-gray-900 bg-gray-900 text-white flex flex-col md:flex-row items-center justify-between gap-6 print:bg-white print:text-black overflow-hidden rounded-[2rem] print:rounded-none">
                <div className="text-center md:text-left">
                  <p className="text-[9px] font-black uppercase tracking-[0.4em] opacity-60 print:opacity-100 mb-1">Designated Section Adviser</p>
                  <h3 className="text-2xl font-black tracking-tight uppercase italic">{selectedProfileSection.adviserName}</h3>
                  <div className="flex flex-wrap justify-center md:justify-start items-center gap-3 mt-2">
                    <span className="text-[9px] font-bold uppercase tracking-widest bg-white/10 px-3 py-1 rounded-full print:bg-gray-100">{selectedProfileSection.adviserPosition || 'N/A'}</span>
                    <span className="text-[9px] font-bold uppercase tracking-widest bg-white/10 px-3 py-1 rounded-full print:bg-gray-100">{selectedProfileSection.adviserStatus || 'Regular Permanent'}</span>
                  </div>
                </div>
                <div className="flex justify-center flex-wrap gap-8 w-full md:w-auto">
                  <div className="text-center">
                    <span className="block text-2xl font-black leading-none">{selectedProfileSection.maleCount}</span>
                    <span className="text-[9px] font-black uppercase tracking-widest opacity-60 print:opacity-100">Males</span>
                  </div>
                  <div className="text-center">
                    <span className="block text-2xl font-black leading-none">{selectedProfileSection.femaleCount}</span>
                    <span className="text-[9px] font-black uppercase tracking-widest opacity-60 print:opacity-100">Females</span>
                  </div>
                  <div className="text-center border-l border-white/20 pl-8 print:border-black">
                    <span className="block text-4xl font-black leading-none italic">{selectedProfileSection.totalStudents}</span>
                    <span className="text-[9px] font-black uppercase tracking-widest opacity-60 print:opacity-100">Total</span>
                  </div>
                </div>
              </div>

              {/* Main Student Table */}
              <div className="flex-1 overflow-x-auto border-2 border-gray-900 rounded-2xl print:rounded-none">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-100 text-[10px] font-black text-gray-900 uppercase tracking-widest border-b-2 border-gray-900">
                      <th className="px-5 py-3 w-12 border-r-2 border-gray-900 text-center">NO.</th>
                      <th className="px-5 py-3 w-40 border-r-2 border-gray-900">LRN Number</th>
                      <th className="px-5 py-3 border-r-2 border-gray-900">Student Full Name (Last, First)</th>
                      <th className="px-5 py-3 w-16 text-center">Gender</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-2 divide-gray-900">
                    {getSectionStudents(selectedProfileSection.id).map((student, idx) => (
                      <tr key={student.id} className="print:break-inside-avoid">
                        <td className="px-5 py-2.5 text-center font-bold text-gray-400 print:text-black border-r-2 border-gray-900">{idx + 1}</td>
                        <td className="px-5 py-2.5 font-mono text-sm text-gray-700 print:text-black border-r-2 border-gray-900 tracking-wider">{student.lrn}</td>
                        <td className="px-5 py-2.5 font-black text-gray-900 uppercase tracking-tight text-[12px] border-r-2 border-gray-900">
                          {student.lastName}, {student.firstName}
                        </td>
                        <td className="px-5 py-2.5 text-center font-bold text-[12px] text-gray-600 print:text-black">
                          {student.gender.charAt(0)}
                        </td>
                      </tr>
                    ))}
                    {getSectionStudents(selectedProfileSection.id).length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-5 py-24 text-center text-gray-400 font-bold italic">
                          No official student records found for this section.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Signature Section */}
              <div className="mt-16 grid grid-cols-1 md:grid-cols-2 gap-16 md:gap-32 px-4 pb-10 print:pb-0">
                <div className="text-center">
                  <div className="border-b-2 border-gray-900 h-14 flex items-end justify-center">
                    <span className="font-black uppercase tracking-tight text-sm italic">
                      {selectedProfileSection.adviserName}
                    </span>
                  </div>
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] mt-3 text-gray-900">Signature of Section Adviser</p>
                  <p className="text-[8px] text-gray-400 font-bold mt-1 uppercase italic">Date Signed: {new Date().toLocaleDateString()}</p>
                </div>
                <div className="text-center">
                  <div className="border-b-2 border-gray-900 h-14 flex items-end justify-center">
                    <span className="font-black uppercase tracking-[0.2em] text-[10px] text-gray-300 italic">OFFICIAL REGISTRAR SEAL</span>
                  </div>
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] mt-3 text-gray-900">Verified By: School Registrar</p>
                </div>
              </div>

              {/* Document Footer */}
              <div className="mt-auto pt-10 text-center opacity-20">
                <p className="text-[9px] font-bold uppercase tracking-[0.5em] text-gray-900 italic">
                  CONFIDENTIAL • OFFICIAL DEPED MANAGEMENT RECORD • SY {schoolYear}
                </p>
              </div>
            </div>
            {/* FORMAL DOCUMENT END */}
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { 
            size: A4 portrait; 
            margin: 0.5in; 
          }
          /* Fix for h-screen overflow-hidden cutting off content */
          html, body {
            height: auto !important;
            overflow: visible !important;
          }
          #root, #root > div, main {
            height: auto !important;
            overflow: visible !important;
            display: block !important;
            position: static !important;
          }
          body { 
            background: white !important; 
            -webkit-print-color-adjust: exact;
            margin: 0;
            padding: 0;
          }
          .no-print { display: none !important; }
          .fixed { position: static !important; }
          .bg-white { background: white !important; }
          table { width: 100% !important; border-collapse: collapse !important; }
          th, td { color: black !important; border-color: black !important; }
          .shadow-2xl, .shadow-xl, .shadow-sm, .shadow-md { box-shadow: none !important; }
          .rounded-[2.5rem], .rounded-3xl, .rounded-[3rem], .rounded-2xl { border-radius: 0 !important; }
          .max-w-4xl { max-width: none !important; width: 100% !important; }
          .min-h-[11.69in] { min-height: 11.69in !important; padding: 0 !important; }
        }
      `}} />
    </div>
  );
};

export default MasterClassListPage;
