import json
from app.core.database import Base, engine, SessionLocal
from app.models import Subject, SubjectStats, SubjectPrerequisite, UniversityPathway, UniversityEntry, DiagnosticExample

# ── O Level subjects ──────────────────────────────────────────────────────────
# Codes verified against the official cambridgeinternational.org syllabus list.
O_LEVEL_SUBJECTS = [
    {"code":"4024","level":"O","name":"Mathematics D","category":"Mathematics","practical_workload":1,"reading_writing_load":3,"content_density":8,"description":"Calculators used; focuses on mathematical application and problem solving."},
    {"code":"4037","level":"O","name":"Additional Mathematics","category":"Mathematics","practical_workload":1,"reading_writing_load":3,"content_density":10,"description":"Calculus, vectors, trigonometry and advanced algebra."},
    {"code":"5054","level":"O","name":"Physics","category":"Sciences","practical_workload":8,"reading_writing_load":4,"content_density":8,"description":"Mechanics, thermodynamics, waves, electricity, magnetism and atomic physics."},
    {"code":"5070","level":"O","name":"Chemistry","category":"Sciences","practical_workload":9,"reading_writing_load":4,"content_density":9,"description":"Chemical principles, reactions, organic chemistry and chemical analysis."},
    {"code":"5090","level":"O","name":"Biology","category":"Sciences","practical_workload":8,"reading_writing_load":6,"content_density":9,"description":"Cell biology, plant structure, human anatomy, genetics and ecology."},
    {"code":"5129","level":"O","name":"Combined Science","category":"Sciences","practical_workload":7,"reading_writing_load":4,"content_density":7,"description":"Integrated Physics, Chemistry and Biology for a single science qualification."},
    {"code":"2210","level":"O","name":"Computer Science","category":"Computer Science","practical_workload":7,"reading_writing_load":4,"content_density":8,"description":"Programming, algorithms, data structures and computer architecture."},
    {"code":"1123","level":"O","name":"English Language","category":"Languages","practical_workload":1,"reading_writing_load":10,"content_density":4,"description":"Comprehension, composition, functional writing and communication skills."},
    {"code":"2010","level":"O","name":"Literature in English","category":"Humanities","practical_workload":1,"reading_writing_load":10,"content_density":6,"description":"Close reading and critical analysis through prose, poetry and drama set texts."},
    {"code":"2281","level":"O","name":"Economics","category":"Business","practical_workload":1,"reading_writing_load":7,"content_density":8,"description":"Microeconomics, macroeconomics, market mechanics and global trade."},
    {"code":"7115","level":"O","name":"Business Studies","category":"Business","practical_workload":1,"reading_writing_load":8,"content_density":7,"description":"Business structures, marketing, finance, human resources and operations."},
    {"code":"7707","level":"O","name":"Accounting","category":"Business","practical_workload":1,"reading_writing_load":4,"content_density":9,"description":"Double-entry bookkeeping, ledger accounts, financial statements and ratios."},
    {"code":"7100","level":"O","name":"Commerce","category":"Business","practical_workload":1,"reading_writing_load":6,"content_density":7,"description":"Trade, retail, banking, insurance and consumer protection."},
    {"code":"5014","level":"O","name":"Environmental Management","category":"Sciences","practical_workload":6,"reading_writing_load":6,"content_density":8,"description":"Natural resource management, ecosystems, pollution and sustainable development."},
    {"code":"2069","level":"O","name":"Global Perspectives","category":"Humanities","practical_workload":6,"reading_writing_load":10,"content_density":5,"description":"Global issues through research reports, teamwork and critical reflections."},
    {"code":"2147","level":"O","name":"History","category":"Humanities","practical_workload":1,"reading_writing_load":9,"content_density":7,"description":"19th and 20th century international history through source-based analysis."},
    {"code":"2035","level":"O","name":"Biblical Studies","category":"Humanities","practical_workload":1,"reading_writing_load":8,"content_density":6,"description":"Religious texts, beliefs, practices and ethical issues."},
    {"code":"2251","level":"O","name":"Sociology","category":"Humanities","practical_workload":1,"reading_writing_load":9,"content_density":8,"description":"Sociological theory: family, education, crime and social stratification."},
    {"code":"6090","level":"O","name":"Art and Design","category":"Creative","practical_workload":9,"reading_writing_load":3,"content_density":5,"description":"Drawing, painting and design disciplines assessed through portfolio and exam."},
    {"code":"6130","level":"O","name":"Fashion and Textiles","category":"Creative","practical_workload":8,"reading_writing_load":3,"content_density":5,"description":"Design and textile science with fashion production business context."},
    {"code":"7094","level":"O","name":"Bangladesh Studies","category":"Humanities","practical_workload":1,"reading_writing_load":9,"content_density":8,"description":"History, culture, environment and economic development of Bangladesh."},
    {"code":"3204","level":"O","name":"Bengali","category":"Languages","practical_workload":1,"reading_writing_load":9,"content_density":6,"description":"Advanced composition, comprehension and essay-writing in Bengali."},
    {"code":"2059","level":"O","name":"Pakistan Studies","category":"Humanities","practical_workload":1,"reading_writing_load":10,"content_density":9,"description":"History (2059/01) and Geography (2059/02) of Pakistan."},
    {"code":"2058","level":"O","name":"Islamiyat","category":"Humanities","practical_workload":1,"reading_writing_load":9,"content_density":8,"description":"Islamic history, beliefs, practices and Islamic texts."},
    {"code":"3247","level":"O","name":"Urdu - First Language","category":"Languages","practical_workload":1,"reading_writing_load":9,"content_density":7,"description":"Advanced composition and literary analysis for native Urdu speakers."},
    {"code":"3248","level":"O","name":"Urdu - Second Language","category":"Languages","practical_workload":1,"reading_writing_load":8,"content_density":6,"description":"Comprehension, translation and structured essay writing in Urdu."},
    {"code":"3015","level":"O","name":"French","category":"Languages","practical_workload":1,"reading_writing_load":8,"content_density":6,"description":"Practical French communication through listening, reading, writing and speaking."},
    {"code":"3180","level":"O","name":"Arabic","category":"Languages","practical_workload":1,"reading_writing_load":8,"content_density":6,"description":"Advanced reading, writing and comprehension in Modern Standard Arabic."},
]

# ── A Level subjects ──────────────────────────────────────────────────────────
# Cambridge International AS & A Level syllabus codes.
A_LEVEL_SUBJECTS = [
    {"code":"9709","level":"A","name":"Mathematics","category":"Mathematics","practical_workload":1,"reading_writing_load":3,"content_density":9,"description":"Pure Mathematics, Mechanics and Statistics. Gateway subject for STEM university pathways."},
    {"code":"9231","level":"A","name":"Further Mathematics","category":"Mathematics","practical_workload":1,"reading_writing_load":3,"content_density":10,"description":"Advanced pure mathematics, further mechanics and statistics for exceptional mathematicians."},
    {"code":"9702","level":"A","name":"Physics","category":"Sciences","practical_workload":9,"reading_writing_load":5,"content_density":9,"description":"Comprehensive physics from mechanics and waves to quantum physics and nuclear energy."},
    {"code":"9701","level":"A","name":"Chemistry","category":"Sciences","practical_workload":9,"reading_writing_load":5,"content_density":9,"description":"Physical, inorganic and organic chemistry with laboratory practical assessments."},
    {"code":"9700","level":"A","name":"Biology","category":"Sciences","practical_workload":8,"reading_writing_load":6,"content_density":9,"description":"Cell biology, biochemistry, genetics, ecology and physiology at an advanced level."},
    {"code":"9618","level":"A","name":"Computer Science","category":"Computer Science","practical_workload":7,"reading_writing_load":4,"content_density":9,"description":"Algorithms, data structures, OOP, databases, networking and software engineering."},
    {"code":"9990","level":"A","name":"Psychology","category":"Humanities","practical_workload":3,"reading_writing_load":8,"content_density":8,"description":"Psychological approaches, research methods, cognition, social and clinical psychology."},
    {"code":"9093","level":"A","name":"English Language","category":"Languages","practical_workload":1,"reading_writing_load":10,"content_density":5,"description":"Language analysis, writing for different purposes and language acquisition studies."},
    {"code":"9695","level":"A","name":"Literature in English","category":"Humanities","practical_workload":1,"reading_writing_load":10,"content_density":7,"description":"Critical essay writing on poetry, prose and drama set texts from the literary canon."},
    {"code":"9708","level":"A","name":"Economics","category":"Business","practical_workload":1,"reading_writing_load":7,"content_density":9,"description":"Advanced micro and macroeconomics, market failure, fiscal and monetary policy."},
    {"code":"9609","level":"A","name":"Business","category":"Business","practical_workload":2,"reading_writing_load":8,"content_density":8,"description":"Strategic management, operations, marketing, finance and business decision-making."},
    {"code":"9706","level":"A","name":"Accounting","category":"Business","practical_workload":1,"reading_writing_load":4,"content_density":9,"description":"Financial and management accounting, costing, budgeting and ratio analysis."},
    {"code":"8021","level":"A","name":"Art and Design","category":"Creative","practical_workload":10,"reading_writing_load":3,"content_density":5,"description":"Advanced studio practice, critical studies and development of a personal artistic voice."},
    {"code":"9489","level":"A","name":"History","category":"Humanities","practical_workload":1,"reading_writing_load":10,"content_density":8,"description":"In-depth historical analysis, essay writing and source evaluation across modern world history."},
    {"code":"9084","level":"A","name":"Law","category":"Humanities","practical_workload":1,"reading_writing_load":9,"content_density":8,"description":"Legal principles, contract law, criminal law, tort and constitutional law."},
    {"code":"9694","level":"A","name":"Thinking Skills","category":"Humanities","practical_workload":2,"reading_writing_load":8,"content_density":7,"description":"Critical thinking, problem-solving and logical reasoning applied to real-world scenarios."},
    {"code":"9699","level":"A","name":"Global Perspectives & Research","category":"Humanities","practical_workload":5,"reading_writing_load":9,"content_density":6,"description":"Independent research, global issue analysis and team project work at advanced level."},
    {"code":"8680","level":"A","name":"French Language","category":"Languages","practical_workload":2,"reading_writing_load":9,"content_density":7,"description":"Advanced French reading, writing, listening and speaking with cultural studies."},
]

# ── O Level grade statistics ──────────────────────────────────────────────────
# Cumulative grade-threshold statistics (Global entries).
# 2023–2025: Cambridge official results PDFs.
# 2020–2022: Approximate estimates — 2020/2021 reflect COVID-era grade inflation
#            (teacher-assessed grades); 2022 reflects partial normalization.
# Each tuple: (A*_cumul%, A_cumul%, B_cumul%, C_cumul%, D_cumul%, E_cumul%)
OL_GRADE_STATS = {
    "4024": {2020:(24.1,46.8,71.2,87.5,92.8,96.5), 2021:(22.5,44.0,68.5,86.0,91.5,95.8), 2022:(18.2,38.4,62.0,81.8,87.9,93.2), 2023:(17.4,36.9,60.3,80.4,86.6,92.5), 2024:(17.7,35.6,59.9,80.1,86.7,92.4), 2025:(18.4,35.2,58.3,79.6,86.2,92.1)},
    "4037": {2020:(25.5,53.8,77.5,91.0,94.5,97.2), 2021:(23.0,50.2,74.0,89.5,93.0,96.5), 2022:(17.5,42.8,67.5,84.0,88.5,93.0), 2023:(15.9,41.3,66.0,82.9,87.4,92.4), 2024:(16.4,40.2,61.9,78.8,85.0,90.4), 2025:(20.3,41.3,61.7,78.1,84.0,89.6)},
    "5054": {2020:(25.2,53.2,76.8,92.0,95.5,98.0), 2021:(22.8,50.5,73.5,90.5,94.8,97.5), 2022:(17.2,43.5,66.0,85.0,91.0,95.5), 2023:(18.6,43.7,66.2,85.6,91.5,96.0), 2024:(14.8,42.0,65.4,84.0,89.8,94.7), 2025:(14.7,39.6,63.1,82.2,89.0,94.0)},
    "5070": {2020:(23.5,52.0,76.2,91.5,95.2,97.5), 2021:(20.8,49.2,73.0,90.0,94.0,96.8), 2022:(15.5,42.5,66.5,85.8,91.0,95.0), 2023:(14.8,41.7,65.7,85.2,90.3,94.3), 2024:(14.9,40.1,63.7,83.2,88.8,93.6), 2025:(11.7,38.6,64.1,82.5,88.2,92.9)},
    "5090": {2020:(24.0,55.8,80.2,93.0,96.5,98.8), 2021:(21.5,52.5,77.5,91.5,95.5,98.0), 2022:(15.2,45.0,70.5,87.0,92.8,96.8), 2023:(14.3,44.0,69.6,86.3,92.4,96.5), 2024:(12.1,42.2,66.8,84.4,90.8,95.5), 2025:(16.6,40.5,64.7,84.4,90.5,95.5)},
    "5129": {2020:(5.5,14.0,24.5,46.0,67.0,86.0),  2021:(4.8,12.2,22.0,42.5,63.5,83.5),  2022:(3.0,7.5,15.5,33.0,55.0,76.0),   2023:(2.6,6.1,12.7,24.6,40.6,71.5),   2024:(2.2,7.4,14.9,32.5,55.5,76.4),   2025:(2.8,6.3,12.9,29.0,51.7,74.5)},
    "2210": {2020:(19.5,46.0,73.5,91.0,95.5,97.8), 2021:(16.8,42.5,70.2,89.5,94.5,97.2), 2022:(10.5,34.0,62.0,86.0,92.0,95.5), 2023:(12.1,35.2,60.9,85.3,91.6,95.1), 2024:(5.9,30.8,60.5,84.2,90.5,94.8),  2025:(7.1,30.4,58.0,85.1,90.5,94.6)},
    "1123": {2020:(22.8,47.2,70.5,87.5,94.5,98.5), 2021:(20.5,44.5,67.5,85.5,93.5,98.2), 2022:(14.5,36.0,60.0,81.0,91.5,97.5), 2023:(12.6,33.9,57.4,79.4,90.6,97.3), 2024:(17.3,37.2,59.1,81.5,91.9,97.4), 2025:(15.7,37.1,60.8,82.5,91.9,97.0)},
    "2010": {2020:(31.0,55.5,78.5,91.0,94.8,97.5), 2021:(28.5,52.0,75.5,89.5,93.5,96.8), 2022:(22.5,42.5,66.0,83.0,89.0,93.5), 2023:(19.8,37.9,60.8,77.8,86.6,91.6), 2024:(24.1,47.1,73.3,89.4,92.4,96.0), 2025:(20.2,46.8,71.9,86.1,91.4,94.7)},
    "2281": {2020:(16.5,39.5,63.8,82.5,90.0,95.0), 2021:(14.2,36.5,60.5,80.5,88.5,94.2), 2022:(8.5,28.5,52.0,74.5,84.5,91.5),  2023:(7.7,27.0,51.1,73.4,83.6,91.0),  2024:(6.9,26.3,49.6,70.7,79.8,88.5),  2025:(11.2,31.8,55.5,75.0,83.1,90.8)},
    "7115": {2020:(18.8,41.5,65.8,84.5,91.0,95.5), 2021:(16.5,38.5,62.5,82.5,89.5,94.8), 2022:(10.0,30.0,53.0,75.0,84.5,91.8), 2023:(9.1,28.5,51.8,74.0,83.6,91.2),  2024:(8.2,26.1,50.1,71.9,80.8,88.6),  2025:(10.6,31.9,54.5,75.0,84.1,91.2)},
    "7707": {2020:(20.8,44.5,68.5,87.0,92.0,95.5), 2021:(18.5,41.5,65.5,85.5,90.5,94.8), 2022:(11.5,33.0,56.5,80.0,86.0,91.5), 2023:(10.0,31.0,54.4,78.5,84.4,90.0), 2024:(11.2,30.3,53.1,78.0,84.8,90.2), 2025:(14.5,31.1,52.6,75.5,82.5,88.3)},
    "7100": {2020:(17.0,39.0,64.5,82.5,90.0,95.5), 2021:(14.5,36.0,61.5,80.5,88.5,94.5), 2022:(8.0,27.5,51.0,73.0,84.5,92.0),  2023:(7.1,25.8,49.2,71.5,83.4,91.6),  2024:(7.0,27.8,51.0,71.3,82.7,91.0),  2025:(7.8,25.7,48.4,70.7,82.6,91.4)},
    "5014": {2020:(31.0,56.5,77.5,90.0,94.5,97.8), 2021:(28.5,53.5,74.5,88.0,93.5,97.0), 2022:(22.0,46.0,67.0,82.5,90.5,95.8), 2023:(22.5,46.1,66.7,82.0,89.9,95.4), 2024:(20.0,42.5,64.1,81.5,90.1,95.3), 2025:(15.1,42.8,67.0,83.6,90.6,95.6)},
    "2069": {2020:(41.5,72.5,92.5,98.0,99.5,99.9), 2021:(38.5,70.0,91.0,97.5,99.2,99.8), 2022:(30.0,62.0,86.5,96.5,98.8,99.6), 2023:(34.2,64.4,87.2,96.3,98.9,99.5), 2024:(23.0,60.3,85.3,96.1,98.6,99.7), 2025:(30.3,63.9,86.0,96.4,98.7,99.6)},
    "2147": {2020:(50.5,70.5,83.5,91.0,94.5,96.5), 2021:(47.5,67.5,80.5,89.5,93.0,95.5), 2022:(40.0,58.0,73.5,83.5,88.5,91.5), 2023:(38.6,58.6,73.7,82.5,87.7,90.5), 2024:(42.0,59.7,71.5,85.4,88.7,92.1), 2025:(38.3,48.4,64.1,83.6,87.9,90.6)},
    "2035": {2020:(17.8,41.5,65.8,84.5,91.0,95.5), 2021:(15.5,38.5,62.5,82.5,89.5,94.2), 2022:(9.5,29.5,52.5,73.5,83.5,89.5),  2023:(8.7,26.8,47.7,69.0,81.9,88.1),  2024:(9.0,29.9,54.6,76.3,84.3,90.0),  2025:(8.2,28.1,49.5,73.2,84.2,90.1)},
    "2251": {2020:(21.5,54.0,80.0,92.5,96.0,98.5), 2021:(18.0,50.5,76.5,90.5,95.0,98.0), 2022:(11.5,41.5,68.0,85.5,92.0,96.5), 2023:(10.6,39.1,66.6,85.0,91.6,96.0), 2024:(10.3,41.0,68.6,83.1,89.3,94.5), 2025:(10.1,38.7,65.5,82.1,89.8,94.0)},
    "6090": {2020:(15.0,40.0,74.0,90.0,96.5,99.3), 2021:(12.5,36.5,70.5,87.5,95.5,99.0), 2022:(6.5,22.5,55.0,78.5,91.5,97.5),  2023:(3.4,11.4,35.4,68.4,86.9,94.1),  2024:(8.7,29.9,66.0,84.6,94.6,99.2),  2025:(8.3,30.6,64.6,85.4,94.2,98.5)},
    "6130": {2020:(12.0,42.0,77.5,94.5,97.8,99.2), 2021:(10.5,38.5,74.5,93.0,97.0,99.0), 2022:(6.0,30.5,68.0,90.5,95.0,97.5),  2024:(7.1,34.5,73.1,92.4,95.8,97.1),  2025:(10.1,38.6,73.4,93.6,97.4,99.6)},
    "7094": {2020:(45.5,68.5,84.0,93.5,96.8,98.5), 2021:(42.5,65.5,81.5,92.5,96.0,98.0), 2022:(35.0,57.5,74.5,87.0,93.5,96.5), 2025:(36.7,59.3,76.1,88.3,94.1,97.2)},
    "3204": {2020:(22.0,63.5,89.0,96.5,98.5,99.5), 2021:(19.5,60.5,87.0,95.5,98.0,99.2), 2022:(12.5,51.5,79.0,92.5,96.5,98.5), 2025:(13.1,53.6,80.9,93.4,97.1,98.7)},
    "2059": {2020:(23.5,53.0,79.5,93.0,96.8,98.8), 2021:(20.5,49.5,76.5,91.5,96.0,98.5), 2022:(14.0,40.5,68.0,87.0,93.5,97.5), 2025:(14.2,40.0,67.4,86.2,93.1,97.0)},
    "2058": {2020:(30.5,56.0,79.5,91.5,96.0,98.8), 2021:(27.5,52.5,76.0,89.5,95.0,98.2), 2022:(20.0,44.0,67.5,83.5,92.5,97.0), 2025:(20.6,43.7,66.0,82.9,91.9,96.6)},
    "3247": {2020:(24.5,66.5,91.0,97.5,99.7,99.9), 2021:(21.5,63.5,89.0,96.5,99.5,99.9), 2022:(14.0,54.5,83.0,93.5,99.0,99.8), 2025:(14.3,55.0,83.8,94.1,99.3,99.9)},
    "3248": {2020:(22.5,67.5,92.5,97.8,99.3,99.8), 2021:(19.5,64.5,91.0,97.0,99.0,99.7), 2022:(12.0,55.0,85.5,95.0,98.2,99.3), 2025:(12.1,55.7,86.1,95.6,98.4,99.4)},
    "3015": {2020:(46.5,77.5,91.5,96.5,98.2,99.2), 2021:(43.5,74.5,89.5,95.5,97.5,98.8), 2022:(35.0,67.0,83.0,92.5,95.8,97.8), 2023:(37.2,66.6,81.3,91.6,95.2,97.3), 2024:(23.5,67.7,85.1,91.6,93.5,95.9)},
    "3180": {2020:(58.5,85.0,95.0,98.0,99.3,99.8), 2021:(55.5,82.5,93.5,97.5,99.0,99.7), 2022:(48.5,76.0,89.5,95.5,98.0,99.2), 2023:(46.8,76.3,89.6,96.0,98.4,99.4), 2024:(52.7,76.5,88.3,94.4,97.4,98.8), 2025:(47.3,70.8,86.1,93.6,96.8,98.6)},
}

# ── A Level grade statistics ──────────────────────────────────────────────────
# Cumulative grade-threshold statistics (Global entries).
# 2023–2024: Approximate figures from Cambridge published results reports.
# 2020–2022: Estimates — 2020/2021 reflect COVID-era grade inflation;
#            2022 reflects partial return to normal exam conditions.
# Each tuple: (A*_cumul%, A_cumul%, B_cumul%, C_cumul%, D_cumul%, E_cumul%)
AL_GRADE_STATS = {
    "9709": {2020:(24.5,52.0,76.0,90.5,95.5,98.5), 2021:(21.5,48.5,72.5,88.0,94.0,97.8), 2022:(15.2,40.5,65.0,83.5,91.5,96.8), 2023:(14.5,38.8,63.2,82.1,90.8,96.4), 2024:(14.1,37.5,61.8,81.3,90.2,96.0)},
    "9231": {2020:(37.5,66.5,86.5,95.0,98.0,99.5), 2021:(34.5,63.0,83.5,93.5,97.5,99.2), 2022:(26.5,53.5,76.5,90.5,95.5,98.5), 2023:(25.0,51.5,74.8,89.4,95.0,98.3), 2024:(24.5,50.8,74.2,89.0,94.7,98.0)},
    "9702": {2020:(25.5,54.0,77.5,91.5,96.0,99.0), 2021:(22.5,50.0,74.5,89.5,95.0,98.5), 2022:(16.0,41.5,66.0,84.5,92.5,97.5), 2023:(15.2,40.1,64.8,83.5,91.7,97.0), 2024:(14.8,39.3,63.7,82.9,91.2,96.6)},
    "9701": {2020:(23.8,52.0,76.0,90.5,95.5,98.8), 2021:(21.0,48.5,72.5,88.5,94.5,98.0), 2022:(14.5,39.5,63.5,82.0,90.5,96.5), 2023:(13.8,37.9,62.0,80.8,89.5,95.8), 2024:(13.5,37.2,61.5,80.1,89.0,95.5)},
    "9700": {2020:(23.5,52.0,77.0,91.5,96.5,99.0), 2021:(20.5,48.0,73.0,89.5,95.5,98.5), 2022:(13.5,38.5,64.5,83.5,92.0,97.5), 2023:(12.4,36.8,62.5,82.3,91.0,96.8), 2024:(12.1,36.2,62.0,81.8,90.7,96.5)},
    "9618": {2020:(22.5,47.5,72.5,88.0,94.8,98.0), 2021:(19.5,43.5,68.5,85.5,93.5,97.2), 2022:(12.5,34.0,58.5,80.0,89.5,95.5), 2023:(11.8,32.5,57.0,78.5,88.3,94.7), 2024:(11.5,32.0,56.5,78.0,88.0,94.5)},
    "9990": {2020:(26.0,53.5,78.5,92.5,96.8,99.2), 2021:(23.0,49.5,74.5,90.0,95.5,98.8), 2022:(16.5,40.5,65.5,84.5,92.5,97.8), 2023:(15.5,38.5,63.0,83.2,91.6,97.4), 2024:(15.1,37.9,62.5,82.8,91.3,97.1)},
    "9093": {2020:(19.5,44.5,74.5,91.0,96.5,99.2), 2021:(16.5,40.5,70.0,88.5,95.0,98.8), 2022:(10.0,31.5,60.0,82.0,92.0,97.8), 2023:(8.8,28.5,56.5,79.8,90.9,97.2),  2024:(8.5,28.0,56.0,79.5,90.7,97.0)},
    "9695": {2020:(35.0,62.0,84.5,95.5,98.2,99.7), 2021:(31.5,57.5,81.0,94.0,97.5,99.5), 2022:(23.5,48.0,73.5,90.0,96.0,99.0), 2023:(22.1,45.8,71.2,88.4,95.2,98.7), 2024:(21.8,45.2,70.8,88.0,95.0,98.5)},
    "9708": {2020:(23.0,49.5,73.5,89.0,95.0,98.5), 2021:(20.0,45.5,69.5,86.5,93.5,97.8), 2022:(13.0,35.5,59.0,79.5,90.0,96.0), 2023:(12.3,33.8,57.4,78.1,88.9,95.6), 2024:(12.0,33.5,57.0,77.8,88.7,95.4)},
    "9609": {2020:(20.5,45.5,71.5,87.5,94.5,98.2), 2021:(17.5,41.5,67.0,85.0,93.0,97.5), 2022:(10.0,30.5,55.5,77.5,89.0,95.5), 2023:(9.2,28.3,53.1,75.8,87.5,94.8),  2024:(9.0,28.0,52.8,75.5,87.3,94.6)},
    "9706": {2020:(21.5,47.0,72.0,88.5,95.0,98.0), 2021:(18.5,43.0,68.0,86.0,93.5,97.2), 2022:(11.0,32.5,57.0,79.0,89.0,95.5), 2023:(10.5,30.8,55.2,77.3,87.9,95.1), 2024:(10.2,30.5,54.9,77.0,87.7,94.9)},
    "8021": {2020:(15.0,40.0,78.5,93.5,98.0,99.8), 2021:(12.5,36.0,74.5,91.5,97.5,99.7), 2022:(6.5,24.5,62.0,86.0,95.5,99.3), 2023:(5.8,22.4,58.6,84.2,94.8,99.1),  2024:(5.5,22.1,58.3,84.0,94.6,98.9)},
    "9489": {2020:(34.0,63.0,86.0,96.0,98.2,99.7), 2021:(30.5,58.5,82.5,94.5,97.5,99.5), 2022:(22.5,48.0,74.0,90.0,96.0,99.0), 2023:(21.5,46.3,71.8,88.5,95.1,98.6), 2024:(21.2,46.0,71.5,88.2,94.9,98.4)},
    "9084": {2020:(31.0,59.5,83.5,94.5,97.8,99.5), 2021:(27.5,55.0,79.5,92.5,97.0,99.2), 2022:(19.5,44.5,70.5,87.5,94.5,98.0), 2023:(18.2,42.5,68.1,85.8,93.2,97.5), 2024:(17.9,42.2,67.8,85.5,93.0,97.3)},
    "9694": {2020:(36.0,65.0,87.0,96.0,98.5,99.7), 2021:(32.5,60.5,83.0,94.5,97.8,99.5), 2022:(24.0,50.0,74.5,90.5,96.0,99.0), 2023:(22.4,47.5,71.9,88.6,95.3,98.8), 2024:(22.1,47.2,71.6,88.3,95.1,98.6)},
    "9699": {2020:(46.5,76.0,92.5,97.5,99.2,99.9), 2021:(42.5,71.5,89.5,96.5,98.8,99.8), 2022:(33.0,61.5,82.5,93.5,97.5,99.5), 2023:(31.2,58.4,80.1,92.5,97.2,99.3), 2024:(30.9,58.1,79.8,92.3,97.0,99.1)},
    "8680": {2020:(41.0,70.5,88.5,96.0,98.2,99.6), 2021:(37.5,66.0,85.5,94.5,97.5,99.3), 2022:(28.0,55.5,76.5,90.0,95.5,98.5), 2023:(26.5,52.8,74.1,88.2,94.5,98.0), 2024:(26.2,52.5,73.8,88.0,94.3,97.8)},
}

# Estimated entry counts (not official — used only for entry-trend chart)
OL_BASE_ENTRIES = {
    "1123":90000,"4024":85000,"2058":35000,"2059":35000,"5054":46000,
    "5070":43000,"5090":40000,"5129":30000,"2281":28000,"7115":25000,
    "2069":20000,"2210":18000,"4037":16000,"3248":12000,"7707":12000,
    "2010":7000,"7100":9000,"3180":9000,"2147":9000,"3204":7000,
    "5014":6000,"6090":6000,"7094":5000,"2251":5000,"2035":3000,
    "3247":3000,"3015":4000,"6130":2000,
}
AL_BASE_ENTRIES = {
    "9709":28000,"9702":22000,"9701":20000,"9700":18000,"9708":14000,
    "9609":12000,"9093":10000,"9706":8000,"9618":9000,"9695":7000,
    "9990":6000,"9489":5000,"9084":4000,"9231":4000,"9694":5000,
    "9699":4000,"8021":3000,"8680":3000,
}


# COVID disruption factors relative to 2022 (reference year = 1.0).
# 2020–2021: reduced exam sittings globally; 2023–2024: post-COVID rebound.
_YEAR_FACTOR = {2020: 0.88, 2021: 0.91, 2022: 1.00, 2023: 1.05, 2024: 1.09, 2025: 1.12}

# Per-subject annual compounding growth rate (applied from 2022 reference).
# >1.0 = growing; <1.0 = declining.  Based on observable STEM vs humanities shifts.
_SUBJ_GROWTH = {
    "2210": 1.14, "9618": 1.12,  # Computer Science — explosive growth
    "5090": 1.07, "9700": 1.07,  # Biology
    "2281": 1.06, "9708": 1.05,  # Economics
    "5014": 1.06,                 # Environmental Management
    "4037": 1.05, "9231": 1.04,  # Add./Further Math
    "5054": 1.04, "9702": 1.03,  # Physics
    "5070": 1.04, "9701": 1.03,  # Chemistry
    "4024": 1.03, "9709": 1.02,  # Mathematics
    "1123": 1.02, "9093": 1.02,  # English
    "7707": 1.03, "9706": 1.03,  # Accounting
    "2058": 1.01, "2059": 1.01,  # Islamiyat / Pakistan Studies
    "7094": 1.00, "3204": 0.99,  # Bangladesh/Bengali Studies
    "9084": 1.01, "9694": 0.99,  # Law / Psychology
    "9699": 1.01, "8021": 1.03,  # Sociology / Media Studies
    "9489": 1.00, "9695": 1.00,  # History / English Lit
    "9990": 1.02, "9609": 1.01,  # Psychology / Business
    "8680": 0.99,                 # Languages
    "2010": 0.93,                 # Classical Studies — declining
    "3015": 0.92,                 # Literature (standalone)
    "6130": 0.90,                 # Design Technology
    "3180": 0.94,                 # Music
    "2147": 0.95,                 # ICT legacy (being replaced by CS)
    "6090": 0.97,                 # Art
    "7100": 0.98,                 # Travel & Tourism
    "7115": 0.98,
    "2035": 0.93,                 # Spanish (small cohort)
    "3247": 0.95, "3248": 0.95,  # Urdu
    "2069": 1.01, "5129": 1.04,  # Sociology / CS variant
    "2251": 1.03,
}


def _build_stats(grade_map, base_entries):
    rows = []
    for code, years in grade_map.items():
        base   = base_entries.get(code, 5000)
        growth = _SUBJ_GROWTH.get(code, 1.02)
        for year in sorted(years):
            a_star, a_plus, b_plus, c_plus, d_plus, e_plus = years[year]
            yf      = _YEAR_FACTOR.get(year, 1.0)
            trend   = growth ** (year - 2022)          # compound from 2022 reference
            count   = int(base * yf * trend)
            rows.append({
                "subject_code": code, "year": year, "region": "Global",
                "entry_count": max(500, count),
                "grade_a_star_pct": round(a_star, 1),
                "grade_a_pct":      round(a_plus  - a_star, 1),
                "grade_b_pct":      round(b_plus  - a_plus,  1),
                "grade_c_pct":      round(c_plus  - b_plus,  1),
                "grade_d_pct":      round(d_plus  - c_plus,  1),
                "grade_e_pct":      round(e_plus  - d_plus,  1),
                "pass_rate_pct":    round(e_plus, 1),
            })
    return rows


def _seed_diagnostic_examples(db):
    """
    Seeds 12 high-quality base diagnostic examples covering common subjects,
    command words, and both gap types. These give the AI a solid starting
    context before any student scripts have been uploaded.
    """
    examples = [
        # ── Physics ──────────────────────────────────────────────────────────
        {
            "question_context": "Physics 5054 Paper 2 — Explain why a swimming pool appears shallower than its actual depth when viewed from above.",
            "student_answer": "Because light bends when it goes from water to air so the pool looks shallower.",
            "command_word": "Explain",
            "gap_type": "Structural Keyword",
            "explanation": "The student correctly identifies refraction but omits the Cambridge mark-scheme chain: (1) light travels from a denser medium (water) to a less dense medium (air), (2) the speed of light increases, (3) light bends away from the normal at the boundary, (4) the refracted rays appear to originate from a raised virtual image. Without this step-by-step causal chain, the 'Explain' command word cannot be awarded full marks.",
            "remediation_tips": "For any 'Explain' involving refraction: always state change in medium → change in speed → direction of bending relative to the normal → observable effect. Memorise: denser-to-less-dense means bending away from the normal.",
            "subject_hint": "Physics",
        },
        {
            "question_context": "Physics 5054 Paper 1 — Describe how increasing the length of a resistance wire affects its resistance.",
            "student_answer": "Resistance increases because there are more atoms in the way for electrons to hit.",
            "command_word": "Describe",
            "gap_type": "Structural Keyword",
            "explanation": "The student demonstrates conceptual understanding but uses informal language that Cambridge mark schemes do not credit. The required keywords are: 'greater number of charge carriers (electrons) collide with lattice ions per unit length', 'opposition to current flow increases proportionally'. The phrase 'atoms in the way' is not mark-scheme language and will not earn the point.",
            "remediation_tips": "Replace informal language with mark-scheme vocabulary. For resistance: 'free electrons collide with vibrating lattice ions → transfer kinetic energy → impede current flow'. Resistance ∝ length is the key proportionality statement.",
            "subject_hint": "Physics",
        },
        {
            "question_context": "Physics 5054 Paper 2 — State the principle of conservation of momentum.",
            "student_answer": "Momentum is always the same before and after a collision.",
            "command_word": "State",
            "gap_type": "Structural Keyword",
            "explanation": "The student's answer is incomplete. Cambridge requires: 'The total momentum of a closed system remains constant provided no external forces act on it.' The student omits two critical qualifiers: (1) 'closed system / no external unbalanced force' and (2) the word 'total'. These are the specific marks on the mark scheme.",
            "remediation_tips": "Learn definitions verbatim. For momentum conservation always include: TOTAL momentum, CLOSED system (or: no external resultant force), REMAINS CONSTANT (not 'stays the same'). Practise reciting the full definition.",
            "subject_hint": "Physics",
        },
        # ── Chemistry ────────────────────────────────────────────────────────
        {
            "question_context": "Chemistry 5070 Paper 2 — Explain why reaction rate increases when concentration of hydrochloric acid is increased.",
            "student_answer": "There are more acid particles so there are more collisions and the rate goes up.",
            "command_word": "Explain",
            "gap_type": "Structural Keyword",
            "explanation": "Correct concept identified but the collision theory chain is incomplete. Full mark answer requires: higher concentration → more particles per unit volume → collision frequency per unit time increases → more successful collisions per unit time (i.e., collisions with energy ≥ activation energy) → faster rate. The student omits 'per unit time' and does not mention activation energy threshold or successful collisions.",
            "remediation_tips": "For all rate-of-reaction 'Explain' answers follow this chain: particle density → collision frequency PER UNIT TIME → successful collisions (≥ Ea) → rate. Always write 'per unit time'; Cambridge examiners specifically credit this phrase.",
            "subject_hint": "Chemistry",
        },
        {
            "question_context": "Chemistry 5070 Paper 1 — Describe a chemical test to distinguish between saturated and unsaturated hydrocarbons.",
            "student_answer": "Add bromine water — unsaturated ones decolourise it.",
            "command_word": "Describe",
            "gap_type": "Structural Keyword",
            "explanation": "The student identifies the correct reagent and observation but omits essential procedural detail that Cambridge marks: (1) bromine water is orange/brown in colour, (2) unsaturated hydrocarbons decolourise it to colourless due to addition across the double bond, (3) saturated hydrocarbons show no colour change. Without stating the initial colour and the mechanism ('addition reaction across C=C'), the answer earns only 1 of 2 marks.",
            "remediation_tips": "For chemical tests always state: (1) reagent and its initial appearance, (2) observation with saturated compound, (3) observation with unsaturated compound, (4) conclusion. Bromine water: orange → colourless = unsaturated confirmed.",
            "subject_hint": "Chemistry",
        },
        {
            "question_context": "Chemistry 5070 Paper 2 — Explain why sodium chloride has a high melting point.",
            "student_answer": "Because it has strong ionic bonds which need a lot of energy to break.",
            "command_word": "Explain",
            "gap_type": "Structural Keyword",
            "explanation": "The student correctly identifies ionic bonding but Cambridge requires structural specificity: (1) NaCl has a giant ionic lattice structure, (2) consisting of oppositely charged Na⁺ and Cl⁻ ions, (3) held by strong electrostatic forces of attraction in all directions throughout the lattice, (4) a large amount of energy is required to overcome these forces. Without referencing the 'giant lattice' and 'electrostatic attraction between oppositely charged ions', key marks are lost.",
            "remediation_tips": "For any ionic solid melting point question: giant ionic lattice → strong electrostatic attraction between oppositely charged ions → acts in all directions → requires large energy input. Always specify 'electrostatic' (not just 'ionic bond').",
            "subject_hint": "Chemistry",
        },
        # ── Biology ──────────────────────────────────────────────────────────
        {
            "question_context": "Biology 5090 Paper 2 — Explain how a high concentration of glucose in the blood is reduced by insulin.",
            "student_answer": "Insulin converts glucose to glycogen and stores it in the liver, lowering blood glucose.",
            "command_word": "Explain",
            "gap_type": "Structural Keyword",
            "explanation": "Partially correct but missing the receptor-response signalling chain Cambridge requires: (1) high blood glucose detected by β-cells in the islets of Langerhans in the pancreas, (2) insulin secreted into the bloodstream, (3) insulin binds to target cell receptors in liver and muscle cells, (4) cells increase uptake of glucose, (5) glucose converted to glycogen (glycogenesis) and stored. The student skips the detection and signalling steps which carry marks.",
            "remediation_tips": "For insulin responses follow this chain: stimulus (high glucose) → receptor (pancreas β-cells) → coordinator (insulin released) → effector (liver/muscle cells) → response (glycogenesis). Never skip the detection step — it is always worth a mark.",
            "subject_hint": "Biology",
        },
        {
            "question_context": "Biology 5090 Paper 1 — State three ways in which aerobic respiration differs from anaerobic respiration.",
            "student_answer": "Aerobic uses oxygen and makes more energy. Anaerobic doesn't use oxygen.",
            "command_word": "State",
            "gap_type": "Structural Keyword",
            "explanation": "The student provides only two distinguishing points (oxygen use, relative energy yield) and conflates them into two sentences rather than three clear, distinct statements. Cambridge requires three separate contrasting points: (1) aerobic requires oxygen / anaerobic does not, (2) aerobic produces CO₂ and water / anaerobic produces lactic acid (animals) or ethanol + CO₂ (plants/yeast), (3) aerobic releases far more energy per glucose molecule (38 ATP) / anaerobic releases much less (2 ATP).",
            "remediation_tips": "When 'State 3 differences', write exactly 3 numbered sentences in a comparison format: 'Aerobic... whereas anaerobic...'. Always include: (1) oxygen requirement, (2) products, (3) energy yield with values if possible (38 ATP vs 2 ATP).",
            "subject_hint": "Biology",
        },
        {
            "question_context": "Biology 5090 Paper 2 — Describe the process of osmosis.",
            "student_answer": "Osmosis is when water moves from a high concentration to a low concentration through a membrane.",
            "command_word": "Describe",
            "gap_type": "Conceptual",
            "explanation": "The student has confused osmosis with diffusion. Osmosis is NOT about concentration of water itself but about water potential. The correct definition requires: (1) net movement of water molecules, (2) from a region of higher water potential to a region of lower water potential, (3) through a partially permeable membrane. The student omits 'water potential' — a Cambridge-specific term — and writes 'concentration' which implies diffusion, leading to likely zero marks for this definition.",
            "remediation_tips": "Osmosis MUST reference 'water potential', not 'concentration'. Definition: 'net movement of water molecules from a region of higher water potential to lower water potential through a partially permeable membrane'. Learn this exact wording.",
            "subject_hint": "Biology",
        },
        # ── Mathematics ──────────────────────────────────────────────────────
        {
            "question_context": "Mathematics 4024 Paper 2 — A student was asked to describe the correlation shown in a scatter diagram and estimate the value of y when x = 15.",
            "student_answer": "The graph shows positive correlation. When x is 15, y is about 42.",
            "command_word": "Describe",
            "gap_type": "Structural Keyword",
            "explanation": "For 'Describe correlation', Cambridge expects (1) direction (positive/negative — correct here) AND (2) strength (strong/moderate/weak). Omitting the strength description loses one mark. For the estimation, the student should draw a line of best fit first and state explicitly 'reading from the line of best fit' — an unsupported estimate without this statement risks earning no credit for the method mark even if the value is close.",
            "remediation_tips": "Correlation descriptions always need TWO components: direction + strength (e.g., 'strong positive correlation'). For scatter diagram readings: draw line of best fit first, then annotate on the diagram with dotted lines showing the reading. Write 'from line of best fit, y ≈ ...'.",
            "subject_hint": "Mathematics",
        },
        # ── English Language ──────────────────────────────────────────────────
        {
            "question_context": "English Language 1123 Paper 1 — Question asks students to summarise five ways the writer suggests the river is dangerous.",
            "student_answer": "The writer says the river is very fast and has big rocks. The current is strong and you can drown easily. Animals live there too.",
            "command_word": "Summarise",
            "gap_type": "Structural Keyword",
            "explanation": "The student identifies only 4 points informally and does not use the summarising language Cambridge requires. Major issues: (1) points should be drawn DIRECTLY from the text with selective quotation or close paraphrase, (2) each point should be a distinct danger-specific idea, (3) the answer restates rather than summarises — 'you can drown easily' is inference not textual evidence, (4) 'Animals live there too' is vague and would not be credited as a danger-specific point without elaboration. Cambridge Summary questions award marks for each identifiable, text-based point up to the stated total.",
            "remediation_tips": "For Summary questions: (1) re-read the question and underline the specific focus, (2) skim the text and highlight ONLY relevant points, (3) write each point as a clear statement beginning with 'The writer states/suggests/describes...', (4) do NOT add inference or opinion. Aim for slightly more points than required (6–7 if 5 needed) in case one is rejected.",
            "subject_hint": "English Language",
        },
        # ── Computer Science ──────────────────────────────────────────────────
        {
            "question_context": "Computer Science 2210 Paper 2 — Explain the difference between a compiler and an interpreter.",
            "student_answer": "A compiler translates the whole program at once and an interpreter does it line by line.",
            "command_word": "Explain",
            "gap_type": "Structural Keyword",
            "explanation": "The student correctly identifies the core translation difference but fails to include the consequences that Cambridge marks: (1) compiler — translates entire source code to object code before execution, saves compiled code for repeated execution without re-translation, faster execution; (2) interpreter — translates and executes line by line, does not save object code, re-translates every run, easier for debugging (stops at error line). The answer earns only 1 of the available marks.",
            "remediation_tips": "Compiler vs interpreter: always include OUTPUT (object code saved vs not saved), EXECUTION SPEED (compiled is faster), and DEBUGGING (interpreter easier — stops at first error). A complete answer needs: translation method + output format + execution characteristic.",
            "subject_hint": "Computer Science",
        },
    ]

    for ex in examples:
        db.add(DiagnosticExample(is_seed=True, **ex))
    db.commit()
    print(f"Seeded {len(examples)} diagnostic examples.")


def _seed_universities(db):
    from app.services.recommendation import UNIVERSITY_DB
    count = 0
    for key, unis in UNIVERSITY_DB.items():
        career_track, destination = key.split("|")
        for u in unis:
            al_req = [[code, grade] for code, grade in u.get("al_req", [])]
            db.add(UniversityEntry(
                career_track=career_track,
                destination=destination,
                name=u["name"],
                program=u["program"],
                notes=u.get("notes", ""),
                al_req_json=json.dumps(al_req),
                ol_strong_json=json.dumps(u.get("ol_strong", [])),
            ))
            count += 1
    db.commit()
    print(f"Seeded {count} university entries.")


def seed_database():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # ── Subjects + stats + prereqs (seed once only) ───────────────────────
        if not db.query(Subject).first():
            all_subjects = O_LEVEL_SUBJECTS + A_LEVEL_SUBJECTS
            print(f"Seeding {len(all_subjects)} subjects...")
            for s in all_subjects:
                db.add(Subject(**s))
            db.commit()

            ol_stats = _build_stats(OL_GRADE_STATS, OL_BASE_ENTRIES)
            al_stats = _build_stats(AL_GRADE_STATS, AL_BASE_ENTRIES)
            all_stats = ol_stats + al_stats
            print(f"Seeding {len(all_stats)} stats rows...")
            for sd in all_stats:
                db.add(SubjectStats(**sd))
            db.commit()

            prereqs = [
                {"subject_code":"4037","prerequisite_subject_code":"4024","min_grade":"B","rule_type":"warning",
                 "message":"Additional Mathematics requires a grade B or above in Math D as foundation."},
                {"subject_code":"5054","prerequisite_subject_code":"4024","min_grade":"C","rule_type":"warning",
                 "message":"Physics contains heavy calculations. Math D grade C or above is recommended."},
                {"subject_code":"9231","prerequisite_subject_code":"9709","min_grade":"A","rule_type":"warning",
                 "message":"Further Mathematics requires an A in A Level Mathematics."},
                {"subject_code":"9702","prerequisite_subject_code":"9709","min_grade":"B","rule_type":"warning",
                 "message":"A Level Physics is highly mathematical; A Level Maths at B or above is recommended."},
            ]
            for p in prereqs:
                db.add(SubjectPrerequisite(**p))
            db.commit()

            pathways = [
                {"career_track":"Engineering","destination_country":"UK",
                 "required_o_levels":json.dumps(["4024","5054","5070"]),
                 "locked_a_levels":json.dumps(["A-Level Physics","A-Level Mathematics"])},
                {"career_track":"Medicine","destination_country":"Global",
                 "required_o_levels":json.dumps(["5070","5090","5054"]),
                 "locked_a_levels":json.dumps(["A-Level Biology","A-Level Chemistry"])},
                {"career_track":"Business","destination_country":"Bangladesh",
                 "required_o_levels":json.dumps(["1123","4024","2281"]),
                 "locked_a_levels":json.dumps(["A-Level Economics","A-Level Business"])},
            ]
            for pw in pathways:
                db.add(UniversityPathway(**pw))
            db.commit()

        # ── Universities (seed independently — can be empty after admin deletes) ─
        if not db.query(UniversityEntry).first():
            _seed_universities(db)

        # ── Diagnostic examples (seed once; user uploads accumulate over time) ─
        if not db.query(DiagnosticExample).first():
            _seed_diagnostic_examples(db)

        print("Database seeding completed.")
    except Exception as e:
        db.rollback()
        print(f"Error seeding: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
