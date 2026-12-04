import random
import uuid
import datetime

# Helper to generate IDs similar to the ones in the SQL
def gen_id(prefix, length=12):
    return prefix + uuid.uuid4().hex[:length]

def gen_employee_id():
    return str(random.randint(100, 999))

def gen_lrn():
    return f"2026-{random.randint(10000, 99999)}"

# Data pools
first_names = ["Noah", "Emma", "Liam", "Olivia", "William", "Ava", "James", "Isabella", "Oliver", "Sophia", "Benjamin", "Charlotte", "Elijah", "Mia", "Lucas", "Amelia", "Mason", "Harper", "Logan", "Evelyn"]
last_names = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Rodriguez", "Martinez", "Hernandez", "Lopez", "Gonzalez", "Wilson", "Anderson", "Thomas", "Taylor", "Moore", "Jackson", "Martin"]
positions = ["TEACHER I", "TEACHER II", "TEACHER III", "MASTER TEACHER I", "MASTER TEACHER II"]
grade_levels = ['Kindergarten','Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6','Grade 7','Grade 8','Grade 9']
genders = ["Male", "Female"]
shifts = ["AM", "PM"]
statuses = ["Regular Permanent", "Provisional", "Substitute", "Contractual"]

# Generate Teachers
new_teachers = []
for i in range(10):
    t_id = gen_id("t")
    name = f"{random.choice(first_names)} {random.choice(last_names)}".upper()
    gender = random.choice(genders)
    pos = random.choice(positions)
    status = random.choice(statuses)
    new_teachers.append({
        "id": t_id,
        "employeeId": gen_employee_id(),
        "name": name,
        "gender": gender,
        "position": pos,
        "status": status,
        "isAdviserEligible": 1,
        "specialization": "[]",
        "degree": "BSEd",
        "yearsInService": random.randint(1, 20),
        "availability": "[]"
    })

# Generate Sections
new_sections = []
section_names = ["SUN", "MOON", "MARS", "VENUS", "JUPITER", "SATURN", "URANUS", "NEPTUNE"]
for i in range(5):
    s_id = gen_id("s")
    name = section_names[i]
    grade = random.choice(grade_levels)
    adviser = random.choice(new_teachers)["id"]
    shift = random.choice(shifts)
    new_sections.append({
        "id": s_id,
        "name": name,
        "gradeLevel": grade,
        "adviserId": adviser,
        "room": f"R-{random.randint(101, 505)}",
        "shift": shift,
        "capacity": 30,
        "status": "OK"
    })

# Generate Students
new_students = []
for i in range(30):
    stu_id = gen_id("stu")
    fname = random.choice(first_names)
    lname = random.choice(last_names)
    gender = random.choice(genders)
    section = random.choice(new_sections)
    new_students.append({
        "id": stu_id,
        "lrn": gen_lrn(),
        "firstName": fname,
        "lastName": lname,
        "gender": gender,
        "gradeLevel": section["gradeLevel"],
        "sectionId": section["id"],
        "enrolledAt": "2026-02-28"
    })

# Generate Subjects
new_subjects = []
subj_base = ["Coding", "Robotics", "Ethics", "Logic", "Journalism"]
for subj in subj_base:
    sub_id = f"sub-gen-{subj.lower()}"
    grade = random.choice(grade_levels)
    new_subjects.append({
        "id": sub_id,
        "name": subj,
        "code": subj[:3].upper(),
        "gradeLevel": grade,
        "description": f"Advanced {subj} curriculum",
        "isActive": 1
    })

# Output SQL
print("-- New Random Data Generation")
print("INSERT INTO `teachers` (`id`, `employeeId`, `name`, `gender`, `position`, `status`, `isAdviserEligible`, `specialization`, `degree`, `yearsInService`, `availability`) VALUES")
for i, t in enumerate(new_teachers):
    comma = "," if i < len(new_teachers) - 1 else ";"
    print(f"('{t['id']}', '{t['employeeId']}', '{t['name']}', '{t['gender']}', '{t['position']}', '{t['status']}', {t['isAdviserEligible']}, '{t['specialization']}', '{t['degree']}', {t['yearsInService']}, '{t['availability']}')" + comma)

print("\nINSERT INTO `sections` (`id`, `name`, `gradeLevel`, `adviserId`, `room`, `shift`, `capacity`, `status`) VALUES")
for i, s in enumerate(new_sections):
    comma = "," if i < len(new_sections) - 1 else ";"
    print(f"('{s['id']}', '{s['name']}', '{s['gradeLevel']}', '{s['adviserId']}', '{s['room']}', '{s['shift']}', {s['capacity']}, '{s['status']}')" + comma)

print("\nINSERT INTO `students` (`id`, `lrn`, `firstName`, `lastName`, `gender`, `gradeLevel`, `sectionId`, `enrolledAt`) VALUES")
for i, stu in enumerate(new_students):
    comma = "," if i < len(new_students) - 1 else ";"
    print(f"('{stu['id']}', '{stu['lrn']}', '{stu['firstName']}', '{stu['lastName']}', '{stu['gender']}', '{stu['gradeLevel']}', '{stu['sectionId']}', '{stu['enrolledAt']}')" + comma)

print("\nINSERT INTO `subjects` (`id`, `name`, `code`, `gradeLevel`, `description`, `isActive`) VALUES")
for i, sub in enumerate(new_subjects):
    comma = "," if i < len(new_subjects) - 1 else ";"
    print(f"('{sub['id']}', '{sub['name']}', '{sub['code']}', '{sub['gradeLevel']}', '{sub['description']}', {sub['isActive']})" + comma)
