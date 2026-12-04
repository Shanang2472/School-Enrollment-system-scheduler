
import { Teacher, Student, Section, Schedule, GradeLevel, Shift, AppointmentStatus } from './types';

// Dynamic API base URL - automatically uses the current server's hostname and port
// This allows the app to work both locally and on network devices
// We use window.location.origin + the path to the API directory
const API_BASE = '/api';

async function apiRequest(endpoint: string, options: RequestInit = {}): Promise<any> {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });

  if (!response.ok) {
    let errorMsg = response.statusText;
    try {
      const errData = await response.json();
      if (errData && errData.error) {
        errorMsg = typeof errData.error === 'string' ? errData.error : JSON.stringify(errData.error);
        if (errData.details) {
          errorMsg += ' - ' + JSON.stringify(errData.details);
        }
      }
    } catch (e) {
      // JSON parsing failed, fallback to statusText
    }
    throw new Error(`API error: ${errorMsg}`);
  }

  return response.json();
}

export const db = {
  getTeachers: async (): Promise<Teacher[]> => {
    try {
      return await apiRequest('/teachers.php');
    } catch (error) {
      console.error('Failed to fetch teachers:', error);
      return [];
    }
  },

  saveTeachers: async (teachers: Teacher[]): Promise<Teacher[]> => {
    try {
      const updatedTeachers: Teacher[] = [];

      for (const teacher of teachers) {
        // A real DB id from PHP uniqid('t') starts with 't' and has NO dashes.
        // Generated/imported IDs contain dashes (e.g. 't-imp-...', 'imp-...').
        const isExisting = teacher.id.startsWith('t') && !teacher.id.includes('-');
        if (isExisting) {
          // Existing teacher — update
          await apiRequest('/teachers.php', {
            method: 'PUT',
            body: JSON.stringify(teacher),
          });
          updatedTeachers.push(teacher);
        } else {
          // New teacher — create
          const response = await apiRequest('/teachers.php', {
            method: 'POST',
            body: JSON.stringify(teacher),
          });
          updatedTeachers.push({ ...teacher, id: response.id || teacher.id });
        }
      }

      return updatedTeachers;
    } catch (error) {
      console.error('Failed to save teachers:', error);
      throw error;
    }
  },

  getStudents: async (schoolYear?: string): Promise<Student[]> => {
    try {
      const query = schoolYear ? `?schoolYear=${encodeURIComponent(schoolYear)}` : '';
      return await apiRequest(`/students.php${query}`);
    } catch (error) {
      console.error('Failed to fetch students:', error);
      return [];
    }
  },

  saveStudents: async (students: Student[]): Promise<Student[]> => {
    if (students.length === 0) return [];
    try {
      // Always use POST with ON DUPLICATE KEY UPDATE in PHP — handles both
      // inserts and updates reliably regardless of ID format.
      await apiRequest('/students.php', {
        method: 'POST',
        body: JSON.stringify(students),
      });
      return students;
    } catch (error) {
      console.error('Failed to save students:', error);
      throw error;
    }
  },

  deleteStudent: async (id: string): Promise<void> => {
    try {
      await apiRequest(`/students.php?id=${id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete student:', error);
      throw error;
    }
  },

  getSections: async (schoolYear?: string): Promise<Section[]> => {
    try {
      const query = schoolYear ? `?schoolYear=${encodeURIComponent(schoolYear)}` : '';
      return await apiRequest(`/sections.php${query}`);
    } catch (error) {
      console.error('Failed to fetch sections:', error);
      return [];
    }
  },

  saveSections: async (sections: Section[]): Promise<void> => {
    try {
      for (const section of sections) {
        // A real DB id from PHP starts with 's' and has NO dashes.
        // Generated/imported IDs contain dashes (e.g. 's-imp-...').
        const isExisting = section.id.startsWith('s') && !section.id.includes('-');
        if (isExisting) {
          // Existing section — update
          await apiRequest('/sections.php', {
            method: 'PUT',
            body: JSON.stringify(section),
          });
        } else {
          // New section — create
          await apiRequest('/sections.php', {
            method: 'POST',
            body: JSON.stringify(section),
          });
        }
      }
    } catch (error) {
      console.error('Failed to save sections:', error);
    }
  },

  deleteSection: async (id: string): Promise<void> => {
    try {
      await apiRequest(`/sections.php?id=${id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete section:', error);
      throw error;
    }
  },

  deleteTeacher: async (id: string): Promise<void> => {
    try {
      await apiRequest(`/teachers.php?id=${id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete teacher:', error);
      throw error;
    }
  },

  getSchedules: async (schoolYear?: string): Promise<Schedule[]> => {
    try {
      const query = schoolYear ? `?schoolYear=${encodeURIComponent(schoolYear)}` : '';
      return await apiRequest(`/schedules.php${query}`);
    } catch (error) {
      console.error('Failed to fetch schedules:', error);
      return [];
    }
  },

  saveSchedules: async (schedules: Schedule[]): Promise<void> => {
    if (schedules.length === 0) return;
    
    // We can now send the entire array to our new batch-enabled API
    // If IDs start with 'new', it's a POST (create), otherwise PUT (update)
    // For simplicity, we split them here or just use POST/PUT appropriately
    const toCreate = schedules.filter(s => s.id.startsWith('new-') || s.id.includes('imp-'));
    const toUpdate = schedules.filter(s => !s.id.startsWith('new-') && !s.id.includes('imp-'));

    if (toCreate.length > 0) {
      await apiRequest('/schedules.php', {
        method: 'POST',
        body: JSON.stringify(toCreate),
      });
    }

    if (toUpdate.length > 0) {
      await apiRequest('/schedules.php', {
        method: 'PUT',
        body: JSON.stringify(toUpdate),
      });
    }
  },

  deleteSchedule: async (id: string): Promise<void> => {
    try {
      await apiRequest(`/schedules.php?id=${id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete schedule:', error);
      throw error;
    }
  },

  generateAISchedules: async (payload: {
    teachers: Teacher[];
    sections: Section[];
    subjectsMap: Record<string, string[]>;
    timeSlots: string[];
    shift: Shift;
  }): Promise<Schedule[]> => {
    try {
      return await apiRequest('/generate_schedule.php', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } catch (error) {
      console.error('Failed to generate AI schedules:', error);
      throw error;
    }
  },

  deleteDuplicateSections: async (): Promise<{ message: string, deletedSections: any[] }> => {
    try {
      const response = await apiRequest('/delete_duplicates.php', {
        method: 'DELETE',
      });
      return response;
    } catch (error) {
      console.error('Failed to delete duplicate sections:', error);
      throw error;
    }
  },

  getSettings: async (): Promise<any[]> => {
    try {
      return await apiRequest('/settings.php');
    } catch (error) {
      console.error('Failed to fetch settings:', error);
      return [];
    }
  },

  saveSettings: async (settings: any[]): Promise<void> => {
    try {
      for (const setting of settings) {
        await apiRequest('/settings.php', {
          method: 'POST',
          body: JSON.stringify(setting),
        });
      }
    } catch (error) {
      console.error('Failed to save settings:', error);
    }
  },

  getSF5Imports: async (schoolYear?: string): Promise<any[]> => {
    try {
      const query = schoolYear ? `?schoolYear=${encodeURIComponent(schoolYear)}` : '';
      return await apiRequest(`/sf5_imports.php${query}`);
    } catch (error) {
      console.error('Failed to fetch SF5 imports:', error);
      return [];
    }
  },

  getSF5Import: async (id: number): Promise<any> => {
    try {
      return await apiRequest(`/sf5_imports.php?id=${id}`);
    } catch (error) {
      console.error('Failed to fetch SF5 import:', error);
      return null;
    }
  },

  saveSF5Imports: async (imports: any[]): Promise<void> => {
    try {
      await apiRequest('/sf5_imports.php', {
        method: 'POST',
        body: JSON.stringify(imports),
      });
    } catch (error) {
      console.error('Failed to save SF5 imports:', error);
    }
  },

  deleteSF5Import: async (id: number): Promise<void> => {
    try {
      await apiRequest(`/sf5_imports.php?id=${id}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete SF5 import:', error);
    }
  },

  updateSF5Import: async (importRecord: any): Promise<void> => {
    try {
      await apiRequest('/sf5_imports.php', {
        method: 'PUT',
        body: JSON.stringify(importRecord),
      });
    } catch (error) {
      console.error('Failed to update SF5 import:', error);
      throw error;
    }
  }
};

