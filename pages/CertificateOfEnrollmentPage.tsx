import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../db';
import { Student, Section, Schedule, Teacher, Subject } from '../types';
import DataTable, { DataTableColumn } from '../components/DataTable';
import { StatusBadge } from '../components/EnterpriseUI';

interface CertificateSettings {
  schoolName: string;
  schoolAddress: string;
  schoolEmail: string;
  schoolPhone: string;
  schoolLogo: string;
  municipalityLogo: string;
  schoolYear: string;
  principalName: string;
  registrarName: string;
}

interface CertificateData {
  student: Student;
  section: Section;
  subjects: Array<{
    subject: Subject;
    teacher: Teacher | null;
    schedule: Schedule | null;
    room: string;
  }>;
}

interface CertificateOfEnrollmentPageProps {
  schoolYear: string;
}

const CertificateOfEnrollmentPage: React.FC<CertificateOfEnrollmentPageProps> = ({ schoolYear: currentSchoolYear }) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [selectedSection, setSelectedSection] = useState<string>('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [certificateData, setCertificateData] = useState<CertificateData[]>([]);
  const [govName, setGovName] = useState<string>('Republic of the Philippines');
  const [deptName, setDeptName] = useState<string>('Department of Education');
  const [certificateSettings, setCertificateSettings] = useState<CertificateSettings>({
    schoolName: 'St. Anthony Integrated School',
    schoolAddress: '123 Education Street, Barangay Learning, City of Knowledge, Philippines',
    schoolEmail: 'info@staintony.edu.ph',
    schoolPhone: '(02) 123-4567',
    schoolLogo: '',
    municipalityLogo: '',
    schoolYear: currentSchoolYear,
    principalName: 'DR. JANE DOE, EdD',
    registrarName: 'JUAN DELA CRUZ',
  });

  const convertTo12Hour = (time24: string): string => {
    const [hours, minutes] = time24.split(':').map(Number);
    const period = hours >= 12 ? 'PM' : 'AM';
    const hours12 = hours % 12 || 12;
    return `${hours12}:${minutes.toString().padStart(2, '0')} ${period}`;
  };

  useEffect(() => {
    const fetchData = async () => {
      const [studentsData, sectionsData, schedulesData, teachersData, settingsData] = await Promise.all([
        db.getStudents(currentSchoolYear),
        db.getSections(currentSchoolYear),
        db.getSchedules(currentSchoolYear),
        db.getTeachers(),
        db.getSettings(),
      ]);
      setStudents(studentsData);
      setSections(sectionsData);
      setSchedules(schedulesData);
      setTeachers(teachersData);

      const getSetting = (key: string) => settingsData.find((s: any) => s.setting_key === key)?.setting_value;
      setCertificateSettings({
        schoolName: getSetting('certificate_school_name') || 'St. Anthony Integrated School',
        schoolAddress: getSetting('certificate_school_address') || '123 Education Street, Barangay Learning, City of Knowledge, Philippines',
        schoolEmail: getSetting('certificate_school_email') || 'info@staintony.edu.ph',
        schoolPhone: getSetting('certificate_school_phone') || '(02) 123-4567',
        schoolLogo: getSetting('certificate_school_logo') || '',
        municipalityLogo: getSetting('certificate_municipality_logo') || '',
        schoolYear: currentSchoolYear,
        principalName: getSetting('certificate_principal_name') || 'DR. JANE DOE, EdD',
        registrarName: getSetting('certificate_registrar_name') || 'JUAN DELA CRUZ',
      });
      setGovName(getSetting('header_government_name') || 'Republic of the Philippines');
      setDeptName(getSetting('header_department_name') || 'Department of Education');
    };
    fetchData();
  }, [currentSchoolYear]);

  const enrolledStudents = useMemo(() => {
    return students
      .filter(s => !!s.sectionId)
      .filter(s => !selectedSection || s.sectionId === selectedSection);
  }, [students, selectedSection]);

  const buildCertificatesForStudents = (targetStudents: Student[]) => {
    const certificates: CertificateData[] = targetStudents
      .map(student => {
        const section = sections.find(s => s.id === student.sectionId);
        if (!section) return null;

        const sectionSchedules = schedules.filter(s => s.sectionId === student.sectionId);
        const uniqueSubjects = Array.from(new Set(sectionSchedules.map(s => s.subject))).map(subjectName => ({
          name: subjectName as string,
          code: ((subjectName as string) || '').substring(0, 3).toUpperCase(),
        }));

        const enrolledSubjects = uniqueSubjects.map(subject => {
          const schedule = sectionSchedules.find(
            s => ((s.subject as string) || '').toLowerCase() === subject.name.toLowerCase()
          );
          const teacher = schedule ? teachers.find(t => t.id === schedule.teacherId) || null : null;
          return {
            subject,
            teacher,
            schedule: schedule || null,
            room: section.room || 'TBA',
          };
        });

        return { student, section, subjects: enrolledSubjects };
      })
      .filter(Boolean) as CertificateData[];

    setCertificateData(certificates);
  };

  const generateFromSelection = () => {
    if (selectedStudentIds.length > 0) {
      buildCertificatesForStudents(students.filter(s => selectedStudentIds.includes(s.id)));
    } else if (selectedSection) {
      buildCertificatesForStudents(students.filter(s => s.sectionId === selectedSection));
    }
  };

  const columns: DataTableColumn<Student>[] = [
    {
      id: 'lrn',
      header: 'LRN',
      sortValue: s => s.lrn,
      cell: s => <span className="font-mono text-[11px] text-slate-600 tabular-nums">{s.lrn}</span>,
    },
    {
      id: 'name',
      header: 'Student Name',
      sortValue: s => `${s.lastName}, ${s.firstName}`,
      cell: s => <span className="font-semibold text-slate-900 uppercase">{s.lastName}, {s.firstName}</span>,
    },
    {
      id: 'grade',
      header: 'Grade Level',
      sortValue: s => s.gradeLevel,
      cell: s => <span className="text-slate-700">{s.gradeLevel}</span>,
    },
    {
      id: 'section',
      header: 'Section',
      sortValue: s => sections.find(sec => sec.id === s.sectionId)?.name || '',
      cell: s => {
        const sec = sections.find(x => x.id === s.sectionId);
        return sec ? <StatusBadge tone="blue">{sec.name} ({sec.shift})</StatusBadge> : '—';
      },
    },
    {
      id: 'adviser',
      header: 'Adviser',
      sortValue: s => {
        const sec = sections.find(x => x.id === s.sectionId);
        return teachers.find(t => t.id === sec?.adviserId)?.name || '';
      },
      cell: s => {
        const sec = sections.find(x => x.id === s.sectionId);
        const adv = teachers.find(t => t.id === sec?.adviserId);
        return <span className="text-slate-600">{adv?.name || 'TBA'}</span>;
      },
    },
    {
      id: 'action',
      header: 'Action',
      align: 'right',
      hideable: false,
      sortable: false,
      cell: s => (
        <button
          onClick={() => buildCertificatesForStudents([s])}
          className="btn-primary py-1 px-2.5 text-[11px]"
        >
          Generate Certificate
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="no-print">
        <DataTable
          title="Certificate of Enrollment Generator"
          subtitle="Select a section or check individual enrolled learners to generate printable certificates"
          data={enrolledStudents}
          columns={columns}
          getRowId={s => s.id}
          selectable
          selectedIds={selectedStudentIds}
          onSelectionChange={setSelectedStudentIds}
          searchPlaceholder="Search enrolled student or LRN..."
          searchFilter={(s, q) =>
            `${s.lastName}, ${s.firstName}`.toLowerCase().includes(q) || s.lrn.includes(q)
          }
          toolbarLeft={
            <select
              value={selectedSection}
              onChange={e => setSelectedSection(e.target.value)}
              className="enterprise-select min-w-[220px]"
            >
              <option value="">All Enrolled Sections</option>
              {sections.map(sec => (
                <option key={sec.id} value={sec.id}>
                  {sec.gradeLevel} - {sec.name} ({sec.shift})
                </option>
              ))}
            </select>
          }
          toolbarRight={
            <>
              {(selectedStudentIds.length > 0 || selectedSection) && (
                <button onClick={generateFromSelection} className="btn-primary">
                  {selectedStudentIds.length > 0
                    ? `Generate Selected (${selectedStudentIds.length})`
                    : 'Generate Entire Section'}
                </button>
              )}
              {certificateData.length > 0 && (
                <>
                  <button onClick={() => setCertificateData([])} className="btn-ghost">
                    Clear Preview
                  </button>
                  <button onClick={() => window.print()} className="btn-dark">
                    Print Certificates ({certificateData.length})
                  </button>
                </>
              )}
            </>
          }
          bulkActions={rows => (
            <button onClick={() => buildCertificatesForStudents(rows)} className="btn-primary py-1 px-2.5 text-[11px]">
              Generate {rows.length} Certificates
            </button>
          )}
          enableCsvExport={false}
          defaultPageSize={25}
          maxHeight="340px"
        />
      </div>

      {/* Rendered Certificates */}
      {certificateData.map((cert, index) => (
        <div
          key={index}
          data-cert-index={index}
          className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden print:shadow-none print:border-none print:rounded-none print:m-0 print:p-0 print:page-break-after-always max-w-4xl mx-auto"
        >
          <div className="p-4 print:p-2 border-b-2 border-gray-100 print:border-b print:border-black">
            <div className="flex items-center justify-between">
              <div className="w-20 print:w-16 flex justify-center">
                {certificateSettings.schoolLogo && (
                  <img src={certificateSettings.schoolLogo} alt="School Logo" className="h-14 w-14 print:h-16 print:w-16 object-contain" />
                )}
              </div>
              <div className="flex-1 text-center px-4">
                <p className="text-[10px] print:text-[8px] uppercase tracking-widest text-gray-500 print:text-black leading-tight">{govName}</p>
                <p className="text-[10px] print:text-[9px] font-bold uppercase text-gray-700 print:text-black leading-tight mt-0.5">{deptName}</p>
                <h1 className="text-base print:text-sm font-black uppercase text-gray-900 print:text-black leading-tight mt-1">{certificateSettings.schoolName}</h1>
                <p className="text-[10px] print:text-[8px] text-gray-500 print:text-black leading-tight mt-1">{certificateSettings.schoolAddress}</p>
                <p className="text-[9px] print:text-[8px] text-gray-400 print:text-black leading-tight mt-0.5 italic">
                  Email: {certificateSettings.schoolEmail} | Tel: {certificateSettings.schoolPhone}
                </p>
              </div>
              <div className="w-20 print:w-16 flex justify-center">
                {certificateSettings.municipalityLogo && (
                  <img src={certificateSettings.municipalityLogo} alt="Municipality Logo" className="h-14 w-14 print:h-16 print:w-16 object-contain" />
                )}
              </div>
            </div>
          </div>

          <div className="bg-slate-900 text-white py-3.5 print:py-2 print:bg-white print:text-black print:border-b print:border-black">
            <div className="text-center">
              <h2 className="text-lg print:text-base font-black uppercase tracking-[0.2em]">Certificate of Enrollment</h2>
              <p className="text-[10px] print:text-[9px] font-bold mt-0.5 opacity-80 print:opacity-100 uppercase tracking-widest">
                School Year {certificateSettings.schoolYear}
              </p>
            </div>
          </div>

          <div className="p-8 print:p-4 space-y-6 print:space-y-4">
            <div className="text-center max-w-2xl mx-auto py-3 print:py-2">
              <p className="text-sm print:text-xs leading-relaxed text-gray-600 print:text-black italic">
                This is to certify that the student named below is officially enrolled at{' '}
                <span className="font-bold text-gray-900 print:text-black not-italic">{certificateSettings.schoolName}</span>{' '}
                for the current academic period.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 print:gap-4 border-t border-b border-gray-200 print:border-black py-5 print:py-4">
              <div className="space-y-2.5">
                <p className="text-[10px] font-black text-blue-600 print:text-black uppercase tracking-widest mb-2 underline underline-offset-4">
                  Student Profile
                </p>
                <div className="grid grid-cols-[80px_1fr] gap-x-2 gap-y-1.5 text-xs">
                  <span className="text-gray-500 print:text-black font-bold uppercase text-[9px]">Full Name:</span>
                  <span className="font-black text-gray-900 print:text-black uppercase">{cert.student.lastName}, {cert.student.firstName}</span>
                  <span className="text-gray-500 print:text-black font-bold uppercase text-[9px]">LRN:</span>
                  <span className="font-bold text-gray-800 print:text-black tracking-widest">{cert.student.lrn}</span>
                  <span className="text-gray-500 print:text-black font-bold uppercase text-[9px]">Gender:</span>
                  <span className="font-bold text-gray-800 print:text-black uppercase">{cert.student.gender}</span>
                </div>
              </div>
              <div className="space-y-2.5 border-l border-gray-200 print:border-black pl-8 print:pl-4">
                <p className="text-[10px] font-black text-blue-600 print:text-black uppercase tracking-widest mb-2 underline underline-offset-4">
                  Placement Details
                </p>
                <div className="grid grid-cols-[80px_1fr] gap-x-2 gap-y-1.5 text-xs">
                  <span className="text-gray-500 print:text-black font-bold uppercase text-[9px]">Grade Level:</span>
                  <span className="font-black text-gray-900 print:text-black uppercase">{cert.student.gradeLevel}</span>
                  <span className="text-gray-500 print:text-black font-bold uppercase text-[9px]">Section:</span>
                  <span className="font-bold text-gray-800 print:text-black uppercase">{cert.section.name}</span>
                  <span className="text-gray-500 print:text-black font-bold uppercase text-[9px]">Adviser:</span>
                  <span className="font-bold text-gray-800 print:text-black uppercase">
                    {cert.section.adviserId ? teachers.find(t => t.id === cert.section.adviserId)?.name : 'TBA'}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[10px] font-black text-gray-900 print:text-black uppercase tracking-widest">
                Academic Load • Schedule of Classes
              </p>
              <table className="w-full border-collapse border border-gray-300 print:border-black">
                <thead>
                  <tr className="bg-gray-50 print:bg-white border-b border-gray-300 print:border-black">
                    <th className="px-3 py-2 text-left text-[9px] font-black text-gray-600 print:text-black uppercase tracking-wider">Subject Description</th>
                    <th className="px-3 py-2 text-left text-[9px] font-black text-gray-600 print:text-black uppercase tracking-wider">Class Schedule</th>
                    <th className="px-3 py-2 text-left text-[9px] font-black text-gray-600 print:text-black uppercase tracking-wider">Assigned Teacher</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 print:divide-black">
                  {cert.subjects.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-1.5 text-xs font-bold text-gray-800 print:text-black uppercase">{item.subject.name}</td>
                      <td className="px-3 py-1.5 text-[10px] text-gray-600 print:text-black font-medium">
                        {item.schedule ? (
                          <span className="uppercase">
                            {Array.isArray(item.schedule.days) ? item.schedule.days.join('') : 'TBA'} |{' '}
                            {convertTo12Hour(item.schedule.startTime)} - {convertTo12Hour(item.schedule.endTime)}
                          </span>
                        ) : 'TBA'}
                      </td>
                      <td className="px-3 py-1.5 text-[10px] text-gray-600 print:text-black font-bold uppercase">
                        {item.teacher?.name || 'TBA'}
                      </td>
                    </tr>
                  ))}
                  {cert.subjects.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-xs text-gray-400 italic uppercase">
                        No subjects currently assigned
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="pt-10 print:pt-8 print:mt-auto">
              <div className="grid grid-cols-3 gap-8 print:gap-4">
                <div className="text-center space-y-1">
                  <div className="border-b-2 border-gray-900 print:border-black pb-1">
                    <p className="text-xs print:text-[10px] font-black text-gray-900 print:text-black uppercase">
                      {cert.section.adviserId ? teachers.find(t => t.id === cert.section.adviserId)?.name : 'TBA'}
                    </p>
                  </div>
                  <p className="text-[9px] font-bold text-gray-500 print:text-black uppercase tracking-wider">Class Adviser</p>
                </div>
                <div className="text-center space-y-1">
                  <div className="border-b-2 border-gray-900 print:border-black pb-1">
                    <p className="text-xs print:text-[10px] font-black text-gray-900 print:text-black uppercase">
                      {certificateSettings.registrarName}
                    </p>
                  </div>
                  <p className="text-[9px] font-bold text-gray-500 print:text-black uppercase tracking-wider">School Registrar</p>
                </div>
                <div className="text-center space-y-1">
                  <div className="border-b-2 border-gray-900 print:border-black pb-1">
                    <p className="text-xs print:text-[10px] font-black text-gray-900 print:text-black uppercase">
                      {certificateSettings.principalName}
                    </p>
                  </div>
                  <p className="text-[9px] font-bold text-gray-500 print:text-black uppercase tracking-wider">School Principal</p>
                </div>
              </div>
            </div>

            <div className="mt-10 pt-3 border-t border-gray-200 print:border-black text-center space-y-1 opacity-60 print:opacity-100">
              <p className="text-[9px] font-medium text-gray-500 print:text-black uppercase tracking-widest">
                Verification Required for Authenticity • System Generated Enrollment Document
              </p>
              <p className="text-[8px] font-bold text-gray-400 print:text-black uppercase">
                Issued on {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
              </p>
            </div>
          </div>
        </div>
      ))}

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { size: A4 portrait; margin: 0.4in; }
          html, body { height: auto !important; overflow: visible !important; background: white !important; }
          #root, #root > div, main { height: auto !important; overflow: visible !important; display: block !important; position: static !important; }
          .no-print { display: none !important; }
          [data-cert-index] {
            page-break-after: always !important;
            break-after: page !important;
            height: 10.5in !important;
            position: relative !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            display: flex !important;
            flex-direction: column !important;
          }
          img { -webkit-print-color-adjust: exact; }
          h1, h2, h3, p, span, td, th { color: black !important; }
        }
      `,
      }} />
    </div>
  );
};

export default CertificateOfEnrollmentPage;
