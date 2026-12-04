import random
import uuid

# Helper to generate IDs similar to the ones in the SQL
def gen_id(prefix, length=12):
    return prefix + uuid.uuid4().hex[:length]

def gen_employee_id():
    return f"EMP-{random.randint(200, 999)}"

def gen_lrn():
    return f"2026-{random.randint(10000, 99999)}"

# Data pools
first_names = ["Noah", "Emma", "Liam", "Olivia", "William", "Ava", "James", "Isabella", "Oliver", "Sophia", "Benjamin", "Charlotte", "Elijah", "Mia", "Lucas", "Amelia", "Mason", "Harper", "Logan", "Evelyn", "Abigail", "Ethan", "Emily", "Alexander", "Elizabeth", "Sebastian", "Sofia", "Aiden", "Avery", "Matthew"]
last_names = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Rodriguez", "Martinez", "Hernandez", "Lopez", "Gonzalez", "Wilson", "Anderson", "Thomas", "Taylor", "Moore", "Jackson", "Martin", "Lee", "Perez", "Thompson", "White", "Harris", "Sanchez", "Clark", "Ramirez", "Lewis", "Robinson"]
positions = ["TEACHER I", "TEACHER II", "TEACHER III", "MASTER TEACHER I", "MASTER TEACHER II"]
grade_levels = ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10']
genders = ["Male", "Female"]
shifts = ["AM", "PM"]
statuses = ["Regular Permanent", "Provisional", "Substitute", "Contractual"]

# Generate 10 Teachers
new_teachers = []
for i in range(10):
    new_teachers.append({
        "id": gen_id("t_ext_"),
        "employeeId": gen_employee_id(),
        "name": f"{random.choice(first_names)} {random.choice(last_names)}".upper(),
        "gender": random.choice(genders),
        "position": random.choice(positions),
        "status": random.choice(statuses),
        "yearsInService": random.randint(1, 25)
    })

# Generate 5 Sections
new_sections = []
section_names = ["ORION", "PEGASUS", "PHOENIX", "AQUILA", "LYRA"]
for i in range(5):
    grade = random.choice(grade_levels)
    new_sections.append({
        "id": gen_id("s_ext_"),
        "name": section_names[i],
        "gradeLevel": grade,
        "adviserId": new_teachers[i]["id"],
        "room": f"BLDG-{random.randint(1, 3)}-RM-{random.randint(1, 10)}",
        "shift": random.choice(shifts)
    })

# Generate 30 Students PER section (Total 150)
new_students = []
used_lrns = set()

for section in new_sections:
    for j in range(30):
        lrn = gen_lrn()
        while lrn in used_lrns:
            lrn = gen_lrn()
        used_lrns.add(lrn)
        
        new_students.append({
            "id": gen_id("stu_ext_"),
            "lrn": lrn,
            "firstName": random.choice(first_names),
            "lastName": random.choice(last_names),
            "gender": random.choice(genders),
            "gradeLevel": section["gradeLevel"],
            "sectionId": section["id"]
        })

# Output SQL
with open("generated_records_30.sql", "w") as f:
    f.write("-- Extended Random Records (30 Students per Section)\n")
    f.write("-- Generated on: 2026-02-28\n\n")
    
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

print("File 'generated_records_30.sql' has been created with 150 students (30 per section).")
