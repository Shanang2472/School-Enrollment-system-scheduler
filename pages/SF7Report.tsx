import React, { useState, useMemo, useEffect } from 'react';
import { db } from '../db';
import { Section, Student, Teacher } from '../types';
import { KpiStrip } from '../components/EnterpriseUI';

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
  const [sf7Subtitle] = useState<string>('School Personnel Assignment & Advisory Profile');
  const [schoolYear, setSchoolYear] = useState<string>(currentSchoolYear);
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [sectionsData, studentsData, teachersData, settingsData] = await Promise.all([
          db.getSections(currentSchoolYear),
          db.getStudents(currentSchoolYear),
          db.getTeachers(),
          db.getSettings(),
        ]);
        setSections(sectionsData);
        setStudents(studentsData);
        setTeachers(teachersData);
        if (sectionsData.length > 0 && !selectedSectionId) {
          setSelectedSectionId(sectionsData[0].id);
        }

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

  const activeSection = useMemo(
    () => sections.find(s => s.id === selectedSectionId) || sections[0],
    [selectedSectionId, sections]
  );

  const activeAdviser = useMemo(
    () => teachers.find(t => t.id === activeSection?.adviserId),
    [activeSection, teachers]
  );

  const sectionStudents = useMemo(
    () =>
      students
        .filter(s => s.sectionId === activeSection?.id)
        .sort((a, b) => a.lastName.localeCompare(b.lastName)),
    [activeSection, students]
  );

  const maleCount = sectionStudents.filter(s => s.gender === 'Male').length;
  const femaleCount = sectionStudents.filter(s => s.gender === 'Female').length;

  if (loading) {
    return <div className="enterprise-panel p-12 text-center text-xs text-slate-400">Loading advisory data…</div>;
  }

  if (sections.length === 0) {
    return <div className="enterprise-panel p-12 text-center text-xs text-slate-400">No sections found for SY {schoolYear}. Create a section first.</div>;
  }

  return (
    <div className="space-y-3">
      <KpiStrip
        items={[
          { label: 'Active Section', value: `${activeSection.gradeLevel} - ${activeSection.name}`, sub: `${activeSection.shift} Shift · ${activeSection.room || 'TBD'}`, tone: 'blue' },
          { label: 'Designated Adviser', value: activeAdviser?.name || 'Unassigned', sub: activeAdviser?.position || 'Pending', tone: activeAdviser ? 'emerald' : 'amber' },
          { label: 'Enrolled Count', value: sectionStudents.length, sub: `${maleCount}M · ${femaleCount}F`, tone: 'indigo' },
          { label: 'Capacity', value: `${sectionStudents.length}/${activeSection.capacity}`, sub: 'Seat utilization', tone: 'neutral' },
        ]}
      />

      <div className="page-toolbar">
        <div className="filter-group">
          <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">Section Roster:</label>
          <select
            value={activeSection.id}
            onChange={e => setSelectedSectionId(e.target.value)}
            className="enterprise-select min-w-[240px]"
          >
            {sections.map(s => (
              <option key={s.id} value={s.id}>{s.gradeLevel} - {s.name} ({s.shift})</option>
            ))}
          </select>
        </div>
        <div className="action-group">
          <button onClick={() => window.print()} className="btn-dark">
            Print Advisory Form
          </button>
        </div>
      </div>

      {/* SF7 Formal Document */}
      <div className="bg-white border border-slate-200 rounded-lg p-8 md:p-10 shadow-xs min-h-[11.69in] print:shadow-none print:border-none print:p-0 flex flex-col w-full mx-auto max-w-[8.5in] print:max-w-none">
        <div className="text-center mb-8 border-b-2 border-black pb-6">
          <p className="text-[10px] uppercase font-bold text-gray-500 tracking-[0.2em] mb-1">{govName}</p>
          <p className="text-[16px] font-black uppercase tracking-widest text-gray-900 leading-none">{deptName}</p>
          <div className="flex justify-center space-x-6 mt-1.5 text-[10px] font-bold text-gray-600 uppercase tracking-widest">
            <span>{region}</span>
            <span>•</span>
            <span>{division}</span>
          </div>
          <h2 className="text-2xl font-black mt-6 uppercase tracking-tight text-gray-900 leading-none">{systemName}</h2>
          <p className="text-xs font-bold text-blue-600 uppercase tracking-[0.3em] mt-2">{sf7Subtitle}</p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-0 mb-6 border-2 border-black">
          <div className="p-3 border-r-2 border-b-2 lg:border-b-0 border-black bg-gray-50 print:bg-white text-center">
            <p className="text-[8px] text-gray-500 font-bold uppercase tracking-widest mb-1">School Year</p>
            <p className="font-black text-gray-900 text-base">{schoolYear}</p>
          </div>
          <div className="p-3 border-r-0 lg:border-r-2 border-b-2 lg:border-b-0 border-black text-center">
            <p className="text-[8px] text-gray-500 font-bold uppercase tracking-widest mb-1">Grade Level</p>
            <p className="font-black text-gray-900 text-base uppercase leading-none">{activeSection.gradeLevel}</p>
          </div>
          <div className="p-3 border-r-2 border-black bg-gray-50 print:bg-white text-center">
            <p className="text-[8px] text-gray-500 font-bold uppercase tracking-widest mb-1">Section Name</p>
            <p className="font-black text-gray-900 text-base uppercase leading-none">{activeSection.name}</p>
          </div>
          <div className="p-3 text-center">
            <p className="text-[8px] text-gray-500 font-bold uppercase tracking-widest mb-1">Shift / Room</p>
            <p className="font-black text-gray-900 text-base leading-none uppercase">{activeSection.shift} • {activeSection.room || 'TBD'}</p>
          </div>
        </div>

        <div className="mb-6 p-5 bg-slate-900 text-white flex flex-col md:flex-row items-center justify-between gap-4 print:bg-white print:text-black print:border-2 print:border-black">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.3em] opacity-75 print:opacity-100">Official Section Adviser</p>
            <h3 className="text-2xl font-black tracking-tight mt-1 uppercase">{activeAdviser?.name || 'NOT ASSIGNED'}</h3>
            <div className="flex flex-wrap gap-2 mt-2">
              <span className="text-[9px] font-bold uppercase bg-white/15 px-3 py-1 rounded print:bg-gray-100">{activeAdviser?.position || 'N/A'}</span>
              <span className="text-[9px] font-bold uppercase bg-white/15 px-3 py-1 rounded print:bg-gray-100">{activeAdviser?.status || 'N/A'}</span>
            </div>
          </div>
          <div className="flex gap-8 text-center">
            <div>
              <span className="block text-2xl font-black leading-none">{maleCount}</span>
              <span className="text-[9px] font-bold uppercase tracking-widest opacity-75 print:opacity-100">Males</span>
            </div>
            <div>
              <span className="block text-2xl font-black leading-none">{femaleCount}</span>
              <span className="text-[9px] font-bold uppercase tracking-widest opacity-75 print:opacity-100">Females</span>
            </div>
            <div className="border-l border-white/25 pl-8 print:border-black">
              <span className="block text-3xl font-black leading-none">{sectionStudents.length}</span>
              <span className="text-[9px] font-bold uppercase tracking-widest opacity-75 print:opacity-100">Total</span>
            </div>
          </div>
        </div>

        <div className="flex-1 border-2 border-black">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-gray-100 text-[10px] font-black text-gray-900 uppercase tracking-widest border-b-2 border-black">
                <th className="px-4 py-2.5 w-12 text-center border-r-2 border-black">NO.</th>
                <th className="px-4 py-2.5 w-44 border-r-2 border-black">LRN Number</th>
                <th className="px-4 py-2.5 border-r-2 border-black">Student Full Name (Surname, First Name)</th>
                <th className="px-4 py-2.5 w-16 text-center">Sex</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black">
              {sectionStudents.map((student, idx) => (
                <tr key={student.id} className="print:break-inside-avoid">
                  <td className="px-4 py-2 text-center text-gray-500 font-bold print:text-black border-r-2 border-black tabular-nums">{idx + 1}</td>
                  <td className="px-4 py-2 font-mono text-xs text-gray-800 print:text-black border-r-2 border-black tabular-nums">{student.lrn}</td>
                  <td className="px-4 py-2 font-bold text-gray-900 uppercase text-xs border-r-2 border-black">
                    {student.lastName}, {student.firstName}
                  </td>
                  <td className="px-4 py-2 text-center font-bold text-xs text-gray-700 print:text-black">
                    {student.gender.charAt(0)}
                  </td>
                </tr>
              ))}
              {sectionStudents.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-16 text-center text-gray-400 font-bold uppercase">
                    No official student records found for this advisory section.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-14 grid grid-cols-2 gap-16 px-6 mb-6">
          <div className="text-center">
            <div className="border-b-2 border-black mb-2 h-10 flex items-end justify-center">
              <span className="font-black uppercase text-xs">{activeAdviser?.name || '_________________________'}</span>
            </div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-900">Signature of Section Adviser</p>
            <p className="text-[8px] text-gray-400 font-bold mt-1 uppercase">Generation Date: {new Date().toLocaleDateString()}</p>
          </div>
          <div className="text-center">
            <div className="border-b-2 border-black mb-2 h-10 flex items-end justify-center">
              <span className="font-black uppercase text-xs">_________________________</span>
            </div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-900">Verified by: School Registrar</p>
          </div>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { size: A4 portrait; margin: 0.5in; }
          html, body { height: auto !important; overflow: visible !important; }
          #root, #root > div, main { height: auto !important; overflow: visible !important; display: block !important; position: static !important; }
          body { background: white !important; -webkit-print-color-adjust: exact; margin: 0; padding: 0; }
          .no-print { display: none !important; }
          table { width: 100% !important; border-collapse: collapse !important; }
          th, td { border-color: black !important; color: black !important; }
        }
      `,
      }} />
    </div>
  );
};

export default SF7Report;
