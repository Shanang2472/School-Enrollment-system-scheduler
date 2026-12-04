
import React, { useState, useMemo, useEffect } from 'react';
import { db } from '../db';
import { Section, Student, Teacher } from '../types';

interface SF7ReportProps {
  schoolYear: string;
}

const SF7Report: React.FC<SF7ReportProps> = ({ schoolYear: currentSchoolYear }) => {
  const [sections, setSections] = useState<Section[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);

  const [systemName, setSystemName] = useState<string>('Digital School Form 7 (SF7)');
  const [govName, setGovName] = useState<string>('Republic of the Philippines');
  const [deptName, setDeptName] = useState<string>('Department of Education');
  const [region, setRegion] = useState<string>('Region IV-A CALABARZON');
  const [division, setDivision] = useState<string>('Division of City Schools');
  const [sf7Subtitle, setSf7Subtitle] = useState<string>('School Personnel Assignment & Advisory Profile');
  const [schoolYear, setSchoolYear] = useState<string>('2024-2025');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [sectionsData, studentsData, teachersData, settingsData] = await Promise.all([
          db.getSections(currentSchoolYear),
          db.getStudents(currentSchoolYear),
          db.getTeachers(),
          db.getSettings()
        ]);
        setSections(sectionsData);
        setStudents(studentsData);
        setTeachers(teachersData);

        // Map settings
        const getSetting = (key: string) => settingsData.find((s: any) => s.setting_key === key)?.setting_value;

        setSystemName(getSetting('sf7_title') || getSetting('system_name') || 'Digital School Form 7 (SF7)');
        setGovName(getSetting('header_government_name') || 'Republic of the Philippines');
        setDeptName(getSetting('header_department_name') || 'Department of Education');
        setRegion(getSetting('header_region') || 'Region IV-A CALABARZON');
        setDivision(getSetting('header_division') || 'Division of City Schools');
        setSchoolYear(currentSchoolYear);
      } catch (error) {
        console.error('Failed to fetch data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [currentSchoolYear]);

  const [selectedSectionId, setSelectedSectionId] = useState<string>('');

  const activeSection = useMemo(() =>
    sections.find(s => s.id === selectedSectionId),
    [selectedSectionId, sections]);

  const activeAdviser = useMemo(() =>
    teachers.find(t => t.id === activeSection?.adviserId),
    [activeSection, teachers]);

  const sectionStudents = useMemo(() =>
    students.filter(s => s.sectionId === selectedSectionId)
      .sort((a, b) => a.lastName.localeCompare(b.lastName)),
    [selectedSectionId, students]);

  const maleCount = sectionStudents.filter(s => s.gender === 'Male').length;
  const femaleCount = sectionStudents.filter(s => s.gender === 'Female').length;

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-400">Loading advisory data...</div>;
  }

  if (sections.length === 0) {
    return <div className="p-8 text-center text-gray-400">No sections found. Create one first.</div>;
  }

  if (!activeSection && sections.length > 0) {
    setSelectedSectionId(sections[0].id);
    return <div className="p-8 text-center text-gray-400">Loading section data...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <label className="text-sm font-black text-gray-500 uppercase tracking-widest whitespace-nowrap">Select Section:</label>
          <select
            value={selectedSectionId}
            onChange={e => setSelectedSectionId(e.target.value)}
            className="w-full sm:w-auto border border-gray-200 rounded-2xl px-4 py-3 bg-gray-50 outline-none focus:ring-2 focus:ring-blue-500 text-sm font-bold text-gray-700 appearance-none"
          >
            {sections.map(s => (
              <option key={s.id} value={s.id}>{s.gradeLevel} - {s.name}</option>
            ))}
          </select>
        </div>
        <button
          onClick={handlePrint}
          className="bg-gray-900 text-white px-6 py-3 rounded-2xl font-black text-sm uppercase tracking-widest flex items-center justify-center space-x-3 hover:bg-black transition-all shadow-xl shadow-gray-200 active:scale-95"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 00-2 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
          <span>Print Advisory Form</span>
        </button>
      </div>

      {/* SF7-style Document */}
      <div className="bg-white border-2 border-gray-100 p-12 shadow-2xl rounded-[2.5rem] min-h-[11.69in] print:shadow-none print:border-none print:p-0 print:rounded-none flex flex-col w-full mx-auto max-w-[8.5in] print:max-w-none">
        {/* Formal Header */}
        <div className="text-center mb-10 border-b-2 border-black pb-8">
          <p className="text-[10px] uppercase font-bold text-gray-500 tracking-[0.2em] mb-1">{govName}</p>
          <p className="text-[16px] font-black uppercase tracking-widest text-gray-900 leading-none">{deptName}</p>
          <div className="flex justify-center space-x-6 mt-1.5 text-[10px] font-bold text-gray-600 uppercase tracking-widest">
            <span>{region}</span>
            <span>•</span>
            <span>{division}</span>
          </div>
          <h2 className="text-3xl font-black mt-8 uppercase tracking-tight italic text-gray-900 leading-none">{systemName}</h2>
          <p className="text-xs font-black text-blue-600 uppercase tracking-[0.4em] mt-2">{sf7Subtitle}</p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-0 mb-8 border-2 border-black rounded-2xl overflow-hidden print:rounded-none">
          <div className="p-4 border-r-2 border-b-2 lg:border-b-0 border-black bg-gray-50 print:bg-white text-center">
            <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">School Year</p>
            <p className="font-black text-gray-800 text-lg">{schoolYear}</p>
          </div>
          <div className="p-4 border-r-0 lg:border-r-2 border-b-2 lg:border-b-0 border-black text-center">
            <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Grade Level</p>
            <p className="font-black text-gray-800 text-lg uppercase leading-none tracking-tighter">{activeSection.gradeLevel}</p>
          </div>
          <div className="p-4 border-r-2 border-black bg-gray-50 print:bg-white text-center">
            <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Section Name</p>
            <p className="font-black text-gray-800 text-lg italic uppercase leading-none tracking-tighter">{activeSection.name}</p>
          </div>
          <div className="p-4 text-center">
            <p className="text-[8px] text-gray-400 font-black uppercase tracking-widest mb-1">Shift / Room</p>
            <p className="font-black text-gray-800 text-lg leading-none uppercase">{activeSection.shift} • {activeSection.room}</p>
          </div>
        </div>

        <div className="mb-8 p-8 bg-blue-600 text-white rounded-[2.5rem] flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl shadow-blue-500/20 print:bg-white print:text-black print:border-2 print:border-black print:rounded-none print:shadow-none overflow-hidden">
          <div className="text-center md:text-left">
            <p className="text-[9px] font-black uppercase tracking-[0.4em] opacity-80 print:opacity-100">Official Section Adviser</p>
            <h3 className="text-3xl font-black tracking-tight mt-1 italic uppercase">{activeAdviser?.name || 'NOT ASSIGNED'}</h3>
            <div className="flex flex-wrap justify-center md:justify-start items-center gap-3 mt-3">
              <span className="text-[10px] font-bold uppercase tracking-widest bg-white/20 px-4 py-1.5 rounded-full print:bg-gray-100">{activeAdviser?.position || 'N/A'}</span>
              <span className="text-[10px] font-bold uppercase tracking-widest bg-white/20 px-4 py-1.5 rounded-full print:bg-gray-100">{activeAdviser?.status || 'N/A'}</span>
            </div>
          </div>
          <div className="flex justify-center flex-wrap gap-10 w-full md:w-auto">
            <div className="text-center">
              <span className="block text-3xl font-black leading-none">{maleCount}</span>
              <span className="text-[9px] font-black uppercase tracking-widest opacity-80 print:opacity-100">Males</span>
            </div>
            <div className="text-center">
              <span className="block text-3xl font-black leading-none">{femaleCount}</span>
              <span className="text-[9px] font-black uppercase tracking-widest opacity-80 print:opacity-100">Females</span>
            </div>
            <div className="text-center border-l border-white/30 pl-10 print:border-black">
              <span className="block text-4xl font-black leading-none italic">{sectionStudents.length}</span>
              <span className="text-[9px] font-black uppercase tracking-widest opacity-80 print:opacity-100">Total Enrolled</span>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-x-auto border-2 border-black rounded-2xl print:rounded-none">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-gray-100 text-[10px] font-black text-gray-900 uppercase tracking-widest border-b-2 border-black">
                <th className="px-6 py-4 w-12 text-center border-r-2 border-black">NO.</th>
                <th className="px-6 py-4 w-44 border-r-2 border-black">LRN Number</th>
                <th className="px-6 py-4 border-r-2 border-black">Student Full Name (Surname, First Name)</th>
                <th className="px-6 py-4 w-20 text-center">Sex</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-black">
              {sectionStudents.map((student, idx) => (
                <tr key={student.id} className="print:break-inside-avoid">
                  <td className="px-6 py-3 text-center text-gray-400 font-bold print:text-black border-r-2 border-black">{idx + 1}</td>
                  <td className="px-6 py-3 font-mono text-sm text-gray-700 print:text-black border-r-2 border-black tracking-widest">{student.lrn}</td>
                  <td className="px-6 py-3 font-black text-gray-900 uppercase tracking-tight text-[13px] border-r-2 border-black">
                    {student.lastName}, {student.firstName}
                  </td>
                  <td className="px-6 py-3 text-center font-bold text-sm text-gray-600 print:text-black">
                    {student.gender.charAt(0)}
                  </td>
                </tr>
              ))}
              {sectionStudents.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-6 py-24 text-center text-gray-400 font-bold italic uppercase tracking-[0.2em]">
                    No official student records found for this advisory section.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Signatories Section */}
        <div className="mt-16 grid grid-cols-1 md:grid-cols-2 gap-16 md:gap-32 px-4 md:px-10 mb-8">
          <div className="text-center">
            <div className="border-b-2 border-black mb-3 h-12 flex items-end justify-center">
              <span className="font-black uppercase tracking-tight text-sm italic">{activeAdviser?.name || '_________________________'}</span>
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-900">Signature of Section Adviser</p>
            <p className="text-[8px] text-gray-400 font-bold mt-1 uppercase italic">Generation Date: {new Date().toLocaleDateString()}</p>
          </div>
          <div className="text-center">
            <div className="border-b-2 border-black mb-3 h-12 flex items-end justify-center">
              <span className="font-black uppercase tracking-tighter text-sm italic">_________________________</span>
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-900">Verified by: School Registrar</p>
          </div>
        </div>

        <div className="mt-auto pt-8 border-t-2 border-gray-100 text-center opacity-20 no-print">
          <p className="text-[9px] font-bold uppercase tracking-[1em] text-gray-900">
            {systemName} Record • End of Formal Report
          </p>
        </div>
      </div>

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
          .bg-white { background: white !important; }
          .bg-blue-600 { background: black !important; color: white !important; }
          table { width: 100% !important; border-collapse: collapse !important; }
          th, td { border-color: black !important; color: black !important; }
          .shadow-2xl, .shadow-xl, .shadow-lg, .shadow-sm { box-shadow: none !important; }
          .rounded-[2.5rem], .rounded-[3rem], .rounded-2xl { border-radius: 0 !important; }
        }
      `}} />
    </div>
  );
};

export default SF7Report;
