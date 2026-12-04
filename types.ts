
export enum UserRole {
  ADMIN = 'ADMIN',
  ADVISER = 'ADVISER',
  PRINCIPAL = 'PRINCIPAL'
}

export enum GradeLevel {
  KINDER = 'Kindergarten',
  G1 = 'Grade 1',
  G2 = 'Grade 2',
  G3 = 'Grade 3',
  G4 = 'Grade 4',
  G5 = 'Grade 5',
  G6 = 'Grade 6',
  G7 = 'Grade 7',
  G8 = 'Grade 8',
  G9 = 'Grade 9',
  G10 = 'Grade 10',
  G11 = 'Grade 11',
  G12 = 'Grade 12'
}

export enum Shift {
  AM = 'AM',
  PM = 'PM'
}

export enum AppointmentStatus {
  REGULAR = 'Regular Permanent',
  PROVISIONAL = 'Provisional',
  SUBSTITUTE = 'Substitute',
  CONTRACTUAL = 'Contractual'
}

export interface TeacherAvailability {
  days: string[];
  startTime: string;
  endTime: string;
}

export interface Teacher {
  id: string;
  employeeId: string;
  name: string;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  gender: 'Male' | 'Female';
  fundSource?: string | null;
  position: string;
  natureOfAppointment?: string | null;
  status: AppointmentStatus;
  isAdviserEligible: boolean;
  specialization: string[];
  degree: string;
  baccalaureate?: string | null;
  major?: string | null;
  minor?: string | null;
  postGraduate?: string | null;
  learningAreas?: string | null;
  others?: string | null;
  yearsInService: number;
  availability: TeacherAvailability[];
  dateOfAppointment?: string | null;
  dateOfBirth?: string | null;
}

export interface Section {
  id: string;
  name: string;
  gradeLevel: GradeLevel | string;
  schoolYear: string;
  adviserId: string | null;
  room: string; // Added field
  shift: Shift;
  capacity: number;
  status: 'OK' | 'PENDING';
}

export interface Student {
  id: string;
  lrn: string;
  firstName: string;
  lastName: string;
  gender: 'Male' | 'Female';
  gradeLevel: GradeLevel | string;
  schoolYear: string;
  sectionId: string | null;
  previousSection?: string | null;
  enrolledAt: string;
  generalAverage?: number | null;
  actionTaken?: string | null;
  didNotMeetExpectations?: string | null;
  kinderStandardScore?: number | null;
  kinderInterpretation?: string | null;
  kinderAppraisal?: string | null;
  enrollmentStatus?: 'DRAFT' | 'ENROLLED';
  importBatch?: string | null;
}

export interface Schedule {
  id: string;
  sectionId: string;
  subject: string;
  teacherId: string;
  schoolYear: string;
  startTime: string; // e.g., "07:30"
  endTime: string;   // e.g., "08:30"
  days: string[];    // e.g., ["M", "T", "W", "Th", "F"]
}

export interface ImportLog {
  id: string;
  timestamp: string;
  type: 'STUDENTS' | 'TEACHERS' | 'SECTIONS';
  successCount: number;
  errorCount: number;
  details: string[];
}

export interface Subject {
  name: string;
  code: string;
}

// DepEd K-12 Subject Curriculum
export const getSubjectsByGradeLevel = (gradeLevel: GradeLevel): Subject[] => {
  const baseSubjects: Subject[] = [
    { name: 'Filipino', code: 'FIL' },
    { name: 'English', code: 'ENG' },
    { name: 'Mathematics', code: 'MATH' },
    { name: 'Science', code: 'SCI' },
    { name: 'Araling Panlipunan', code: 'AP' },
    { name: 'Edukasyon sa Pagpapakatao (EsP)', code: 'ESP' },
    { name: 'Music', code: 'MUS' },
    { name: 'Arts', code: 'ART' },
    { name: 'Physical Education', code: 'PE' },
    { name: 'Health', code: 'HEA' }
  ];

  switch (gradeLevel) {
    case GradeLevel.KINDER:
      return [
        { name: 'Filipino', code: 'FIL' },
        { name: 'English', code: 'ENG' },
        { name: 'Mathematics', code: 'MATH' },
        { name: 'Science', code: 'SCI' },
        { name: 'Music', code: 'MUS' },
        { name: 'Arts', code: 'ART' },
        { name: 'Physical Education', code: 'PE' },
        { name: 'Health', code: 'HEA' },
        { name: 'Edukasyon sa Pagpapakatao (EsP)', code: 'ESP' }
      ];
    case GradeLevel.G1:
    case GradeLevel.G2:
    case GradeLevel.G3:
      return [
        { name: 'Mother Tongue', code: 'MT' },
        ...baseSubjects
      ];
    case GradeLevel.G4:
    case GradeLevel.G5:
    case GradeLevel.G6:
      return [
        ...baseSubjects,
        { name: 'EPP / TLE', code: 'EPP' }
      ];
    case GradeLevel.G7:
    case GradeLevel.G8:
    case GradeLevel.G9:
    case GradeLevel.G10:
    case GradeLevel.G11:
    case GradeLevel.G12:
      return [
        { name: 'Filipino', code: 'FIL' },
        { name: 'English', code: 'ENG' },
        { name: 'Mathematics', code: 'MATH' },
        { name: 'Science', code: 'SCI' },
        { name: 'Araling Panlipunan', code: 'AP' },
        { name: 'Edukasyon sa Pagpapakatao (EsP)', code: 'ESP' },
        { name: 'Music', code: 'MUS' },
        { name: 'Arts', code: 'ART' },
        { name: 'Physical Education', code: 'PE' },
        { name: 'Health', code: 'HEA' },
        { name: 'Technology and Livelihood Education (TLE)', code: 'TLE' }
      ];
    default:
      return [];
  }
};
