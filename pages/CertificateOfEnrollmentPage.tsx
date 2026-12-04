import React, { useState, useEffect } from 'react';
import { db } from '../db';
import { Student, Section, Schedule, Teacher, Subject } from '../types';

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
  const [selectedStudent, setSelectedStudent] = useState<string>('');
  const [certificateData, setCertificateData] = useState<CertificateData[]>([]);
  const [certificateSettings, setCertificateSettings] = useState<CertificateSettings>({
    schoolName: 'St. Anthony Integrated School',
    schoolAddress: '123 Education Street, Barangay Learning, City of Knowledge, Philippines',
    schoolEmail: 'info@staintony.edu.ph',
    schoolPhone: '(02) 123-4567',
    schoolLogo: '',
    municipalityLogo: '',
    schoolYear: '2024-2025',
    principalName: 'DR. JANE DOE, EdD',
    registrarName: 'JUAN DELA CRUZ'
  });

  const dayMap: { [key: string]: string } = {
    'M': 'Monday',
    'T': 'Tuesday',
    'W': 'Wednesday',
    'Th': 'Thursday',
    'F': 'Friday',
    'S': 'Saturday',
    'Su': 'Sunday'
  };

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
        db.getSettings()
      ]);
      setStudents(studentsData);
      setSections(sectionsData);
      setSchedules(schedulesData);
      setTeachers(teachersData);

      // Extract certificate settings
      const getSetting = (key: string) => settingsData.find((s: any) => s.setting_key === key)?.setting_value;

      const certificateSettings: CertificateSettings = {
        schoolName: getSetting('certificate_school_name') || 'St. Anthony Integrated School',
        schoolAddress: getSetting('certificate_school_address') || '123 Education Street, Barangay Learning, City of Knowledge, Philippines',
        schoolEmail: getSetting('certificate_school_email') || 'info@staintony.edu.ph',
        schoolPhone: getSetting('certificate_school_phone') || '(02) 123-4567',
        schoolLogo: getSetting('certificate_school_logo') || '',
        municipalityLogo: getSetting('certificate_municipality_logo') || '',
        schoolYear: currentSchoolYear,
        principalName: getSetting('certificate_principal_name') || 'DR. JANE DOE, EdD',
        registrarName: getSetting('certificate_registrar_name') || 'JUAN DELA CRUZ'
      };
      setCertificateSettings(certificateSettings);
      setGovName(getSetting('header_government_name') || 'Republic of the Philippines');
      setDeptName(getSetting('header_department_name') || 'Department of Education');
    };
    fetchData();
  }, [currentSchoolYear]);

  const [govName, setGovName] = useState<string>('Republic of the Philippines');
  const [deptName, setDeptName] = useState<string>('Department of Education');

  const generateCertificate = () => {
    let targetStudents: Student[] = [];

    if (selectedStudent) {
      const student = students.find(s => s.id === selectedStudent);
      if (student) targetStudents = [student];
    } else if (selectedSection) {
      targetStudents = students.filter(s => s.sectionId === selectedSection);
    }

    const certificates: CertificateData[] = targetStudents.map(student => {
      const section = sections.find(s => s.id === student.sectionId);
      if (!section) return null;

      // Get all schedules for this section to determine enrolled subjects
      const sectionSchedules = schedules.filter(s => s.sectionId === student.sectionId);

      // Extract unique subjects from schedules
      const uniqueSubjects = Array.from(new Set(sectionSchedules.map(s => s.subject)))
        .map(subjectName => ({ name: subjectName as string, code: ((subjectName as string) || '').substring(0, 3).toUpperCase() }));

      const enrolledSubjects = uniqueSubjects.map(subject => {
        // Find the schedule for this subject
        const schedule = sectionSchedules.find(s =>
          ((s.subject as string) || '').toLowerCase() === subject.name.toLowerCase()
        );

        // Get the teacher from the schedule
        const teacher = schedule ? teachers.find(t => t.id === schedule.teacherId) : null;

        const room = section.room || 'TBA';

        return {
          subject,
          teacher: teacher,
          schedule: schedule,
          room
        };
      });

      return {
        student,
        section,
        subjects: enrolledSubjects
      };
    }).filter(Boolean) as CertificateData[];

    setCertificateData(certificates);
  };

  const handlePrint = () => {
    if (certificateData.length === 0) return;
    window.print();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <h2 className="text-xl font-bold text-gray-800">Certificate of Enrollment</h2>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={generateCertificate}
            className="bg-blue-600 text-white px-4 py-2 rounded-xl font-semibold flex items-center space-x-2 hover:bg-blue-700 transition-colors text-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            <span>Generate Certificate</span>
          </button>
          {certificateData.length > 0 && (
            <button
              onClick={handlePrint}
              className="bg-white text-gray-900 border border-gray-200 px-4 py-2 rounded-xl font-semibold flex items-center space-x-2 hover:bg-gray-50 transition-colors shadow-sm text-sm"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
              <span>Print Certificate</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 no-print">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="text-sm font-bold text-gray-700">Select Section</label>
            <select
              value={selectedSection}
              onChange={(e) => {
                setSelectedSection(e.target.value);
                setSelectedStudent('');
              }}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium text-sm"
            >
              <option value="">-- Choose Section --</option>
              {sections.map(section => (
                <option key={section.id} value={section.id}>
                  {section.name} ({section.gradeLevel}) - {section.shift}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-bold text-gray-700">Or Select Individual Student</label>
            <select
              value={selectedStudent}
              onChange={(e) => {
                setSelectedStudent(e.target.value);
                setSelectedSection('');
              }}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium text-sm"
            >
              <option value="">-- Choose Student --</option>
              {students.filter(s => s.sectionId).map(student => {
                const section = sections.find(sec => sec.id === student.sectionId);
                return (
                  <option key={student.id} value={student.id}>
                    {student.lastName}, {student.firstName} ({student.gradeLevel}) - {section?.name}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </div>

      {certificateData.map((cert, index) => (
        <div key={index} data-cert-index={index} className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden print:shadow-none print:border-none print:rounded-none print:m-0 print:p-0 print:page-break-after-always">
          {/* Letter Head */}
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
                <p className="text-[9px] print:text-[8px] text-gray-400 print:text-black leading-tight mt-0.5 italic">Email: {certificateSettings.schoolEmail} | Tel: {certificateSettings.schoolPhone}</p>
              </div>
              <div className="w-20 print:w-16 flex justify-center">
                {certificateSettings.municipalityLogo && (
                  <img src={certificateSettings.municipalityLogo} alt="Municipality Logo" className="h-14 w-14 print:h-16 print:w-16 object-contain" />
                )}
              </div>
            </div>
          </div>

          {/* Certificate Title Banner */}
          <div className="bg-gray-900 text-white py-4 print:py-2 print:bg-white print:text-black print:border-b print:border-black">
            <div className="text-center">
              <h2 className="text-xl print:text-lg font-black uppercase tracking-[0.2em]">Certificate of Enrollment</h2>
              <p className="text-[10px] print:text-[9px] font-bold mt-1 opacity-80 print:opacity-100 uppercase tracking-widest">School Year {certificateSettings.schoolYear}</p>
            </div>
          </div>

          <div className="p-8 print:p-4 space-y-6 print:space-y-4">
            {/* Main Statement */}
            <div className="text-center max-w-2xl mx-auto py-4 print:py-2">
              <p className="text-sm print:text-xs leading-relaxed text-gray-600 print:text-black italic">
                This is to certify that the student named below is officially enrolled at
                <span className="font-bold text-gray-900 print:text-black not-italic"> {certificateSettings.schoolName} </span>
                for the current academic period.
              </p>
            </div>

            {/* Information Grid */}
            <div className="grid grid-cols-2 gap-8 print:gap-4 border-t border-b border-gray-50 print:border-black py-6 print:py-4">
              <div className="space-y-3">
                <p className="text-[10px] font-black text-blue-600 print:text-black uppercase tracking-widest mb-2 italic underline underline-offset-4">Student Profile</p>
                <div className="grid grid-cols-[80px_1fr] gap-x-2 gap-y-1.5 text-xs">
                  <span className="text-gray-400 print:text-black font-bold uppercase text-[9px]">Full Name:</span>
                  <span className="font-black text-gray-900 print:text-black uppercase">{cert.student.lastName}, {cert.student.firstName}</span>

                  <span className="text-gray-400 print:text-black font-bold uppercase text-[9px]">LRN:</span>
                  <span className="font-bold text-gray-800 print:text-black tracking-widest">{cert.student.lrn}</span>

                  <span className="text-gray-400 print:text-black font-bold uppercase text-[9px]">Gender:</span>
                  <span className="font-bold text-gray-800 print:text-black uppercase">{cert.student.gender}</span>
                </div>
              </div>
              <div className="space-y-3 border-l border-gray-50 print:border-black pl-8 print:pl-4">
                <p className="text-[10px] font-black text-blue-600 print:text-black uppercase tracking-widest mb-2 italic underline underline-offset-4">Placement Details</p>
                <div className="grid grid-cols-[80px_1fr] gap-x-2 gap-y-1.5 text-xs">
                  <span className="text-gray-400 print:text-black font-bold uppercase text-[9px]">Grade Level:</span>
                  <span className="font-black text-gray-900 print:text-black uppercase">{cert.student.gradeLevel}</span>

                  <span className="text-gray-400 print:text-black font-bold uppercase text-[9px]">Section:</span>
                  <span className="font-bold text-gray-800 print:text-black uppercase">{cert.section.name}</span>

                  <span className="text-gray-400 print:text-black font-bold uppercase text-[9px]">Adviser:</span>
                  <span className="font-bold text-gray-800 print:text-black uppercase">
                    {cert.section.adviserId ? teachers.find(t => t.id === cert.section.adviserId)?.name : 'TBA'}
                  </span>
                </div>
              </div>
            </div>

            {/* Subjects Table */}
            <div className="space-y-2">
              <p className="text-[10px] font-black text-gray-900 print:text-black uppercase tracking-widest italic">Academic Load • Schedule of Classes</p>
              <table className="w-full border-collapse border border-gray-200 print:border-black">
                <thead>
                  <tr className="bg-gray-50 print:bg-white border-b border-gray-200 print:border-black">
                    <th className="px-3 py-2 text-left text-[9px] font-black text-gray-500 print:text-black uppercase tracking-wider">Subject Description</th>
                    <th className="px-3 py-2 text-left text-[9px] font-black text-gray-500 print:text-black uppercase tracking-wider">Class Schedule</th>
                    <th className="px-3 py-2 text-left text-[9px] font-black text-gray-500 print:text-black uppercase tracking-wider">Assigned Teacher</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 print:divide-black">
                  {cert.subjects.map((item, idx) => (
                    <tr key={idx} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-3 py-1.5 text-xs font-bold text-gray-800 print:text-black uppercase tracking-tight">{item.subject.name}</td>
                      <td className="px-3 py-1.5 text-[10px] text-gray-600 print:text-black font-medium">
                        {item.schedule ? (
                          <span className="uppercase">
                            {Array.isArray(item.schedule.days) ? item.schedule.days.join('') : 'TBA'} |
                            {convertTo12Hour(item.schedule.startTime)} - {convertTo12Hour(item.schedule.endTime)}
                          </span>
                        ) : 'TBA'}
                      </td>
                      <td className="px-3 py-1.5 text-[10px] text-gray-500 print:text-black font-bold uppercase tracking-tight">
                        {item.teacher?.name || 'TBA'}
                      </td>
                    </tr>
                  ))}
                  {cert.subjects.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-3 py-8 text-center text-xs text-gray-400 italic font-medium uppercase tracking-widest">No subjects currently assigned</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Signatories Section */}
            <div className="pt-12 print:pt-8 print:mt-auto">
              <div className="grid grid-cols-3 gap-8 print:gap-4">
                <div className="text-center space-y-1">
                  <div className="border-b-2 border-gray-900 print:border-black pb-1">
                    <p className="text-xs print:text-[10px] font-black text-gray-900 print:text-black uppercase tracking-tighter">
                      {cert.section.adviserId ? teachers.find(t => t.id === cert.section.adviserId)?.name : 'TBA'}
                    </p>
                  </div>
                  <p className="text-[9px] font-black text-gray-400 print:text-black uppercase tracking-[0.15em] italic">Class Adviser</p>
                </div>

                <div className="text-center space-y-1">
                  <div className="border-b-2 border-gray-900 print:border-black pb-1">
                    <p className="text-xs print:text-[10px] font-black text-gray-900 print:text-black uppercase tracking-tighter">
                      {certificateSettings.registrarName}
                    </p>
                  </div>
                  <p className="text-[9px] font-black text-gray-400 print:text-black uppercase tracking-[0.15em] italic">School Registrar</p>
                </div>

                <div className="text-center space-y-1">
                  <div className="border-b-2 border-gray-900 print:border-black pb-1">
                    <p className="text-xs print:text-[10px] font-black text-gray-900 print:text-black uppercase tracking-tighter">
                      {certificateSettings.principalName}
                    </p>
                  </div>
                  <p className="text-[9px] font-black text-gray-400 print:text-black uppercase tracking-[0.15em] italic">School Principal</p>
                </div>
              </div>
            </div>

            {/* Validation Note */}
            <div className="mt-12 pt-4 border-t border-gray-50 print:border-black text-center space-y-1 opacity-40 print:opacity-100">
              <p className="text-[9px] font-medium text-gray-500 print:text-black uppercase tracking-widest">
                Verification Required for Authenticity • System Generated Enrollment Document
              </p>
              <p className="text-[8px] font-bold text-gray-400 print:text-black uppercase tracking-tight">
                Issued on {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
              </p>
            </div>
          </div>
        </div>
      ))}

      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          @page { 
            size: A4 portrait; 
            margin: 0.4in; 
          }
          html, body {
            height: auto !important;
            overflow: visible !important;
            background: white !important;
          }
          #root, #root > div, main {
            height: auto !important;
            overflow: visible !important;
            display: block !important;
            position: static !important;
          }
          .no-print { display: none !important; }
          
          /* Force one page per certificate and fix page spill */
          [data-cert-index] {
            page-break-after: always !important;
            break-after: page !important;
            height: 10.5in !important; /* Slightly less than A4 height to prevent spill */
            position: relative !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            display: flex !important;
            flex-direction: column !important;
          }

          /* Ensure images print colors/opacity */
          img { -webkit-print-color-adjust: exact; }
          
          /* Typography scaling for print */
          h1, h2, h3, p, span, td, th {
            color: black !important;
          }
        }
      `}} />
    </div>
  );
};

export default CertificateOfEnrollmentPage;
