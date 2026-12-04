import random
import uuid

# Helper to generate IDs similar to the ones in the SQL
def gen_id(prefix, length=12):
    return prefix + uuid.uuid4().hex[:length]

def gen_employee_id():
    return f"EMP-{random.randint(1000, 9999)}"

def gen_lrn():
    return f"2026-{random.randint(100000, 999999)}"

# Data pools
first_names = ["James", "Mary", "Robert", "Patricia", "John", "Jennifer", "Michael", "Linda", "William", "Elizabeth", "David", "Barbara", "Richard", "Susan", "Joseph", "Jessica", "Thomas", "Sarah", "Christopher", "Karen", "Charles", "Lisa", "Daniel", "Nancy", "Matthew", "Sandra", "Anthony", "Betty", "Mark", "Ashley", "Donald", "Emily", "Steven", "Donna", "Andrew", "Michelle", "Paul", "Dorothy", "Joshua", "Carol"]
last_names = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Rodriguez", "Martinez", "Hernandez", "Lopez", "Gonzalez", "Wilson", "Anderson", "Thomas", "Taylor", "Moore", "Jackson", "Martin", "Lee", "Perez", "Thompson", "White", "Harris", "Sanchez", "Clark", "Ramirez", "Lewis", "Robinson", "Walker", "Young", "Allen", "King", "Wright", "Scott", "Torres", "Nguyen", "Hill", "Flores"]
positions = ["TEACHER I", "TEACHER II", "TEACHER III", "MASTER TEACHER I", "MASTER TEACHER II"]
grade_levels = ['Kindergarten', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9']
genders = ["Male", "Female"]
shifts = ["AM", "PM"]
statuses = ["Regular Permanent", "Provisional", "Substitute", "Contractual"]

# Target: 30 Students per section, let's do 2 sections per grade level
sections_per_grade = 2
students_per_section = 30

new_teachers = []
new_sections = []
new_students = []
used_lrns = set()

# 1. Generate Teachers (enough for all sections)
total_sections = len(grade_levels) * sections_per_grade
for i in range(total_sections):
    t_id = gen_id("t_v3_")
    new_teachers.append({
        "id": t_id,
        "employeeId": gen_employee_id(),
        "name": f"{random.choice(first_names)} {random.choice(last_names)}".upper(),
        "gender": random.choice(genders),
        "position": random.choice(positions),
        "status": random.choice(statuses),
        "yearsInService": random.randint(1, 20)
    })

# 2. Generate Sections and Students
section_counter = 0
for grade in grade_levels:
    grade_name_short = grade.replace(" ", "")
    for s_idx in range(sections_per_grade):
        s_id = gen_id(f"s_{grade_name_short}_{s_idx}_")
        s_name = f"{grade_name_short.upper()}-{chr(65+s_idx)}" # Grade 1-A, 1-B etc
        
        adviser = new_teachers[section_counter]
        section_counter += 1
        
        new_sections.append({
            "id": s_id,
            "name": s_name,
            "gradeLevel": grade,
            "adviserId": adviser["id"],
            "room": f"BLDG-{random.randint(1, 5)}-RM-{random.randint(1, 20)}",
            "shift": random.choice(shifts)
        })
        
        # Generate 30 students for this grade/section
        for stu_idx in range(students_per_section):
            lrn = gen_lrn()
            while lrn in used_lrns:
                lrn = gen_lrn()
            used_lrns.add(lrn)
            
            new_students.append({
                "id": gen_id(f"stu_{grade_name_short}_{s_idx}_{stu_idx}_"),
                "lrn": lrn,
                "firstName": random.choice(first_names),
                "lastName": random.choice(last_names),
                "gender": random.choice(genders),
                "gradeLevel": grade,
                "sectionId": s_id
            })

# 3. Write to SQL file
with open("bulk_generated_records.sql", "w") as f:
    f.write("-- Bulk Generated Records (30 Students per Section, 2 Sections per Grade)\n")
    f.write("-- Total Students: 600\n")
    f.write("-- Total Sections: 20\n\n")

    f.write("INSERT INTO `teachers` (`id`, `employeeId`, `name`, `gender`, `position`, `status`, `isAdviserEligible`, `specialization`, `degree`, `yearsInService`, `availability`) VALUES\n")
    for i, t in enumerate(new_teachers):
        comma = "," if i < len(new_teachers) - 1 else ";\n\n"
        f.write(f"('{t['id']}', '{t['employeeId']}', '{t['name']}', '{t['gender']}', '{t['position']}', '{t['status']}', 1, '[]', 'BSEd', {t['yearsInService']}, '[]'){comma}")

    f.write("INSERT INTO `sections` (`id`, `name`, `gradeLevel`, `adviserId`, `room`, `shift`, `capacity`, `status`) VALUES\n")
    for i, s in enumerate(new_sections):
        comma = "," if i < len(new_sections) - 1 else ";\n\n"
        f.write(f"('{s['id']}', '{s['name']}', '{s['gradeLevel']}', '{s['adviserId']}', '{s['room']}', '{s['shift']}', 30, 'OK'){comma}")

    f.write("INSERT INTO `students` (`id`, `lrn`, `firstName`, `lastName`, `gender`, `gradeLevel`, `sectionId`, `enrolledAt`) VALUES\n")
    for i, stu in enumerate(new_students):
        comma = "," if i < len(new_students) - 1 else ";\n"
        f.write(f"('{stu['id']}', '{stu['lrn']}', '{stu['firstName']}', '{stu['lastName']}', '{stu['gender']}', '{stu['gradeLevel']}', '{stu['sectionId']}', '2026-02-28'){comma}")

print("File 'bulk_generated_records.sql' created successfully with 600 student records.")
