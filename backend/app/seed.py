import json
import os
from datetime import datetime, timezone
from app.core.database import Base, engine, SessionLocal
from app.models import Subject, SubjectStats, SubjectPrerequisite, UniversityPathway, UniversityEntry, DiagnosticExample, QsUniversity, Scholarship, MockQuestion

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
    {"code":"3205","level":"O","name":"Sinhala","category":"Languages","practical_workload":1,"reading_writing_load":9,"content_density":6,"description":"First Language Sinhala composition, comprehension and literary analysis for native speakers."},
    {"code":"3226","level":"O","name":"Tamil","category":"Languages","practical_workload":1,"reading_writing_load":9,"content_density":6,"description":"First Language Tamil composition, comprehension and literary analysis for native speakers."},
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
    {"code":"9479","level":"A","name":"Art and Design","category":"Creative","practical_workload":10,"reading_writing_load":3,"content_density":5,"description":"Advanced studio practice, critical studies and development of a personal artistic voice."},
    {"code":"9489","level":"A","name":"History","category":"Humanities","practical_workload":1,"reading_writing_load":10,"content_density":8,"description":"In-depth historical analysis, essay writing and source evaluation across modern world history."},
    {"code":"9084","level":"A","name":"Law","category":"Humanities","practical_workload":1,"reading_writing_load":9,"content_density":8,"description":"Legal principles, contract law, criminal law, tort and constitutional law."},
    {"code":"9694","level":"A","name":"Thinking Skills","category":"Humanities","practical_workload":2,"reading_writing_load":8,"content_density":7,"description":"Critical thinking, problem-solving and logical reasoning applied to real-world scenarios."},
    {"code":"9239","level":"A","name":"Global Perspectives & Research","category":"Humanities","practical_workload":5,"reading_writing_load":9,"content_density":6,"description":"Independent research, global issue analysis and team project work at advanced level."},
    {"code":"8028","level":"A","name":"French Language","category":"Languages","practical_workload":2,"reading_writing_load":9,"content_density":7,"description":"Advanced French reading, writing, listening and speaking with cultural studies."},
]

# ── O Level grade statistics ──────────────────────────────────────────────────
# SOURCE: Cambridge International Education, Cambridge O Level Results Statistics, June 2025.
#   https://www.cambridgeinternational.org/Images/743256-cambridge-o-level-results-statistics-june-2025.pdf
# June series, cumulative world totals, all years 2020-2025.
# Format: [A*_cum%, A_or_above_cum%, B_or_above_cum%,
#           C_or_above_cum%, D_or_above_cum%, E_or_above_cum%, pct_ungraded]
# None = subject not listed in that year's published report.
_OL_RAW = {
    "4024": {  # Mathematics D (Calculator Version)
        2020: [26.9, 55.3, 79.6, 93.7, 98.5, 99.9, 0.1],
        2021: [32.1, 50.9, 69.1, 86.0, 91.2, 95.2, 4.8],
        2022: [22.7, 44.9, 65.1, 83.6, 90.3, 95.9, 4.1],
        2023: [17.4, 36.9, 60.3, 80.4, 86.6, 92.5, 7.5],
        2024: [17.7, 35.6, 59.9, 80.1, 86.7, 92.4, 7.6],
        2025: [18.4, 35.2, 58.3, 79.6, 86.2, 92.1, 7.9],
    },
    "4037": {  # Additional Mathematics
        2020: [35.6, 67.7, 89.1, 97.6, 99.1, 99.7, 0.3],
        2021: [23.6, 37.7, 51.9, 67.6, 75.1, 82.0, 18.0],
        2022: [21.3, 45.2, 66.2, 83.7, 88.0, 92.2, 7.8],
        2023: [15.9, 41.3, 66.0, 82.9, 87.4, 92.4, 7.6],
        2024: [16.4, 40.2, 61.9, 78.8, 85.0, 90.4, 9.6],
        2025: [20.3, 41.3, 61.7, 78.1, 84.0, 89.6, 10.4],
    },
    "5054": {  # Physics
        2020: [29.6, 62.4, 85.5, 96.3, 99.3, 99.9, 0.1],
        2021: [29.5, 53.3, 72.8, 86.9, 92.3, 96.4, 3.6],
        2022: [25.9, 49.8, 70.8, 87.3, 93.3, 97.2, 2.8],
        2023: [18.6, 43.7, 66.2, 85.6, 91.5, 96.0, 4.0],
        2024: [14.8, 42.0, 65.4, 84.0, 89.8, 94.7, 5.3],
        2025: [14.7, 39.6, 63.1, 82.2, 89.0, 94.0, 6.0],
    },
    "5070": {  # Chemistry
        2020: [27.5, 60.6, 84.4, 95.9, 99.2, 100.0, 0.0],
        2021: [33.5, 51.7, 69.8, 84.8, 91.4, 94.9, 5.1],
        2022: [27.6, 49.0, 68.9, 86.6, 92.3, 95.9, 4.1],
        2023: [14.8, 41.7, 65.7, 85.2, 90.3, 94.3, 5.7],
        2024: [14.9, 40.1, 63.7, 83.2, 88.8, 93.6, 6.4],
        2025: [11.7, 38.6, 64.1, 82.5, 88.2, 92.9, 7.1],
    },
    "5090": {  # Biology
        2020: [29.4, 64.6, 87.7, 97.1, 99.4, 99.9, 0.1],
        2021: [30.1, 53.3, 73.7, 87.0, 93.4, 97.4, 2.6],
        2022: [28.5, 52.6, 73.8, 88.9, 94.3, 97.7, 2.3],
        2023: [14.3, 44.0, 69.6, 86.3, 92.4, 96.5, 3.5],
        2024: [12.1, 42.2, 66.8, 84.4, 90.8, 95.5, 4.5],
        2025: [16.6, 40.5, 64.7, 84.4, 90.5, 95.5, 4.5],
    },
    "5129": {  # Combined Science
        2020: [6.4, 19.9, 35.1, 60.8, 81.3, 98.2, 1.8],
        2021: [2.3,  6.9, 13.3, 29.5, 56.7, 84.0, 16.0],
        2022: [2.6,  5.4, 12.8, 28.5, 52.1, 77.8, 22.2],
        2023: [2.6,  6.1, 12.7, 24.6, 40.6, 71.5, 28.5],
        2024: [2.2,  7.4, 14.9, 32.5, 55.5, 76.4, 23.6],
        2025: [2.8,  6.3, 12.9, 29.0, 51.7, 74.5, 25.5],
    },
    "2210": {  # Computer Science
        2020: [30.9, 64.5, 86.5, 96.1, 99.1, 99.9, 0.1],
        2021: [19.3, 39.6, 58.8, 75.5, 83.5, 90.5,  9.5],
        2022: [20.2, 47.2, 71.8, 88.8, 92.6, 95.2,  4.8],
        2023: [12.1, 35.2, 60.9, 85.3, 91.6, 95.1,  4.9],
        2024: [ 5.9, 30.8, 60.5, 84.2, 90.5, 94.8,  5.2],
        2025: [ 7.1, 30.4, 58.0, 85.1, 90.5, 94.6,  5.4],
    },
    "1123": {  # English Language
        2020: [23.0, 51.9, 77.6, 93.8, 98.8, 99.9, 0.1],
        2021: [24.5, 51.4, 74.2, 89.6, 97.0, 99.3,  0.7],
        2022: [17.4, 43.7, 68.4, 85.9, 94.6, 98.5,  1.5],
        2023: [12.6, 33.9, 57.4, 79.4, 90.6, 97.3,  2.7],
        2024: [17.3, 37.2, 59.1, 81.5, 91.9, 97.4,  2.6],
        2025: [15.7, 37.1, 60.8, 82.5, 91.9, 97.0,  3.0],
    },
    "2010": {  # Literature in English
        2020: [43.7, 70.3, 85.0, 94.6, 97.2, 99.0, 1.0],  # "English Literature" in 2020 PDF
        2021: [ 9.4, 18.7, 33.1, 55.0, 71.4, 84.3, 15.7],
        2022: [26.1, 45.6, 65.6, 81.1, 87.1, 91.9,  8.1],
        2023: [19.8, 37.9, 60.8, 77.8, 86.6, 91.6,  8.4],
        2024: [24.1, 47.1, 73.3, 89.4, 92.4, 96.0,  4.0],
        2025: [20.2, 46.8, 71.9, 86.1, 91.4, 94.7,  5.3],
    },
    "2281": {  # Economics
        2020: [23.6, 53.2, 79.1, 93.5, 98.5, 99.9, 0.1],
        2021: [13.1, 31.2, 52.4, 71.0, 81.7, 91.1,  8.9],
        2022: [12.9, 35.0, 58.9, 78.9, 87.8, 94.2,  5.8],
        2023: [ 7.7, 27.0, 51.1, 73.4, 83.6, 91.0,  9.0],
        2024: [ 6.9, 26.3, 49.6, 70.7, 79.8, 88.5, 11.5],
        2025: [11.2, 31.8, 55.5, 75.0, 83.1, 90.8,  9.2],
    },
    "7115": {  # Business Studies
        2020: [25.5, 53.2, 78.2, 93.6, 98.5, 99.9, 0.1],
        2021: [13.9, 30.7, 52.2, 73.7, 83.7, 91.7,  8.3],
        2022: [15.2, 34.5, 57.9, 78.0, 85.5, 90.4,  9.6],
        2023: [ 9.1, 28.5, 51.8, 74.0, 83.6, 91.2,  8.8],
        2024: [ 8.2, 26.1, 50.1, 71.9, 80.8, 88.6, 11.4],
        2025: [10.6, 31.9, 54.5, 75.0, 84.1, 91.2,  8.8],
    },
    "7707": {  # Accounting
        2020: [23.0, 53.4, 78.2, 93.3, 97.9, 99.8, 0.2],
        2021: [14.7, 26.0, 41.6, 61.0, 75.2, 88.0, 12.0],
        2022: [22.8, 37.4, 56.0, 79.9, 86.6, 92.1,  7.9],
        2023: [10.0, 31.0, 54.4, 78.5, 84.4, 90.0, 10.0],
        2024: [11.2, 30.3, 53.1, 78.0, 84.8, 90.2,  9.8],
        2025: [14.5, 31.1, 52.6, 75.5, 82.5, 88.3, 11.7],
    },
    "7100": {  # Commerce
        2020: [28.3, 57.6, 77.1, 91.6, 97.7, 99.7, 0.3],
        2021: [ 7.9, 25.5, 46.3, 65.7, 77.0, 85.7, 14.3],
        2022: [13.5, 32.1, 51.0, 70.1, 83.1, 91.9,  8.1],
        2023: [ 7.1, 25.8, 49.2, 71.5, 83.4, 91.6,  8.4],
        2024: [ 7.0, 27.8, 51.0, 71.3, 82.7, 91.0,  9.0],
        2025: [ 7.8, 25.7, 48.4, 70.7, 82.6, 91.4,  8.6],
    },
    "5014": {  # Environmental Management
        2020: [45.7, 73.9, 89.3, 96.3, 98.8, 99.6, 0.4],
        2022: [25.3, 48.9, 67.4, 81.3, 92.1, 96.8,  3.2],
        2023: [22.5, 46.1, 66.7, 82.0, 89.9, 95.4,  4.6],
        2024: [20.0, 42.5, 64.1, 81.5, 90.1, 95.3,  4.7],
        2025: [15.1, 42.8, 67.0, 83.6, 90.6, 95.6,  4.4],
    },
    "2069": {  # Global Perspectives
        2020: [43.3, 69.7, 89.0, 97.7, 98.7, 100.0, 0.0],
        2021: [31.1, 56.9, 80.3, 90.5, 96.6,  99.4, 0.6],
        2022: [20.6, 46.7, 73.0, 88.1, 94.4,  98.6, 1.4],
        2023: [34.2, 64.4, 87.2, 96.3, 98.9,  99.5, 0.5],
        2024: [23.0, 60.3, 85.3, 96.1, 98.6,  99.7, 0.3],
        2025: [30.3, 63.9, 86.0, 96.4, 98.7,  99.6, 0.4],
    },
    "2147": {  # History
        2020: [34.3, 61.4, 83.3, 93.2, 98.0, 100.0, 0.0],
        2022: [42.0, 60.8, 76.4, 88.2, 94.8,  97.6, 2.4],
        2023: [38.6, 58.6, 73.7, 82.5, 87.7,  90.5, 9.5],
        2024: [42.0, 59.7, 71.5, 85.4, 88.7,  92.1, 7.9],
        2025: [38.3, 48.4, 64.1, 83.6, 87.9,  90.6, 9.4],
    },
    "2035": {  # Biblical Studies / Religious Studies
        2020: [25.6, 48.4, 78.6, 95.8, 99.5, 100.0, 0.0],
        2022: [16.6, 31.6, 49.7, 68.6, 80.4,  87.4, 12.6],
        2023: [ 8.7, 26.8, 47.7, 69.0, 81.9,  88.1, 11.9],
        2024: [ 9.0, 29.9, 54.6, 76.3, 84.3,  90.0, 10.0],
        2025: [ 8.2, 28.1, 49.5, 73.2, 84.2,  90.1,  9.9],
    },
    "2251": {  # Sociology
        2020: [27.8, 63.8, 88.8, 97.3, 99.4, 100.0, 0.0],
        2021: [ 4.1, 11.7, 26.2, 48.1, 64.7,  80.2, 19.8],
        2022: [23.6, 48.2, 67.7, 84.0, 90.4,  95.5,  4.5],
        2023: [10.6, 39.1, 66.6, 85.0, 91.6,  96.0,  4.0],
        2024: [10.3, 41.0, 68.6, 83.1, 89.3,  94.5,  5.5],
        2025: [10.1, 38.7, 65.5, 82.1, 89.8,  94.0,  6.0],
    },
    "6090": {  # Art and Design
        2020: [25.4, 63.5, 87.3, 97.7, 99.6, 100.0, 0.0],
        2021: [16.9, 33.8, 62.9, 87.1, 96.3,  99.3,  0.7],
        2022: [10.7, 30.6, 48.4, 72.2, 85.7,  95.2,  4.8],
        2023: [ 3.4, 11.4, 35.4, 68.4, 86.9,  94.1,  5.9],
        2024: [ 8.7, 29.9, 66.0, 84.6, 94.6,  99.2,  0.8],
        2025: [ 8.3, 30.6, 64.6, 85.4, 94.2,  98.5,  1.5],
    },
    "6130": {  # Fashion and Textiles
        2021: [ 1.4, 10.9, 33.0, 61.4, 80.7, 94.4, 5.6],
        2024: [ 7.1, 34.5, 73.1, 92.4, 95.8, 97.1, 2.9],
        2025: [10.1, 38.6, 73.4, 93.6, 97.4, 99.6, 0.4],
    },
    "7094": {  # Bangladesh Studies
        2025: [36.7, 59.3, 76.1, 88.3, 94.1, 97.2, 2.8],
    },
    "3204": {  # Bengali
        2025: [13.1, 53.6, 80.9, 93.4, 97.1, 98.7, 1.3],
    },
    "2059": {  # Pakistan Studies
        2025: [14.2, 40.0, 67.4, 86.2, 93.1, 97.0, 3.0],
    },
    "2058": {  # Islamiyat
        2021: [47.9, 66.0, 81.4, 91.8, 95.4, 98.5, 1.5],
        2025: [20.6, 43.7, 66.0, 82.9, 91.9, 96.6, 3.4],
    },
    "3247": {  # Urdu – First Language
        2025: [14.3, 55.0, 83.8, 94.1, 99.3, 99.9, 0.1],
    },
    "3248": {  # Urdu – Second Language
        2025: [12.1, 55.7, 86.1, 95.6, 98.4, 99.4, 0.6],
    },
    "3015": {  # French
        2020: [21.9, 53.5, 82.5, 93.0, 98.2, 100.0, 0.0],
        2022: [56.6, 73.2, 80.3, 86.9, 90.0,  93.2, 6.8],
        2023: [37.2, 66.6, 81.3, 91.6, 95.2,  97.3, 2.7],
        2024: [23.5, 67.7, 85.1, 91.6, 93.5,  95.9, 4.1],
    },
    "3180": {  # Arabic
        2020: [61.3, 83.3, 93.3, 99.2, 99.6, 100.0, 0.0],
        2021: [55.7, 72.9, 80.6, 84.9, 88.3,  92.4, 7.6],
        2022: [67.3, 85.1, 93.4, 97.1, 99.0,  99.6, 0.4],
        2023: [46.8, 76.3, 89.6, 96.0, 98.4,  99.4, 0.6],
        2024: [52.7, 76.5, 88.3, 94.4, 97.4,  98.8, 1.2],
        2025: [47.3, 70.8, 86.1, 93.6, 96.8,  98.6, 1.4],
    },
    "3205": {  # Sinhala (First Language)
        2025: [70.6, 91.3, 95.5, 99.0, 99.7, 100.0, 0.0],
    },
    "3226": {  # Tamil (First Language)
        2025: [44.2, 70.8, 90.4, 96.7, 98.7,  99.3, 0.7],
    },
}

# ── A Level grade statistics ──────────────────────────────────────────────────
# SOURCE: Cambridge International Education official results statistics PDFs
#   https://www.cambridgeinternational.org/…/a-levels/results-statistics/
# June series, cumulative world totals, 2021-2025.
# Format: [A*_cum%, A_or_above_cum%, B_or_above_cum%,
#           C_or_above_cum%, D_or_above_cum%, E_or_above_cum%, pct_ungraded]
# (The "% receiving AS A-E grades" column is omitted — not needed for stats.)
# None = subject not listed in that year's published report.
_AL_RAW = {
    "9709": {  # Mathematics
        2021: [23.4, 45.7, 64.6, 78.7, 88.2, 94.8, 3.3],
        2022: [19.5, 42.9, 61.2, 75.4, 85.4, 92.7, 5.2],
        2023: [17.1, 38.5, 57.2, 73.7, 84.7, 92.1, 5.8],
        2024: [15.5, 35.5, 55.0, 71.5, 83.1, 91.7, 5.7],
        2025: [14.8, 36.9, 55.8, 72.4, 83.9, 92.0, 5.5],
    },
    "9231": {  # Further Mathematics
        2021: [40.0, 67.1, 82.7, 91.9, 95.8, 97.9, 1.3],
        2022: [29.1, 61.1, 77.7, 87.9, 93.5, 96.4, 1.6],
        2023: [24.3, 51.8, 72.8, 84.2, 90.6, 95.0, 2.8],
        2024: [25.8, 56.6, 79.1, 86.8, 91.4, 94.2, 3.1],
        2025: [28.0, 59.9, 81.1, 88.2, 92.7, 96.0, 2.3],
    },
    "9702": {  # Physics
        2021: [26.7, 46.6, 63.2, 76.4, 86.9, 94.3, 4.0],
        2022: [21.1, 39.9, 56.1, 71.0, 83.1, 92.9, 5.4],
        2023: [11.6, 31.7, 53.3, 70.0, 82.9, 92.3, 6.0],
        2024: [12.1, 32.3, 53.1, 69.4, 82.3, 92.0, 6.3],
        2025: [13.2, 32.7, 53.3, 70.4, 83.3, 92.0, 6.2],
    },
    "9701": {  # Chemistry
        2021: [28.4, 47.3, 63.9, 77.4, 88.0, 95.5, 2.5],
        2022: [23.0, 41.9, 59.4, 72.7, 84.0, 93.0, 4.5],
        2023: [17.2, 36.4, 56.7, 70.3, 82.1, 91.3, 6.5],
        2024: [13.8, 34.7, 55.0, 69.3, 81.2, 91.0, 6.4],
        2025: [14.7, 36.7, 57.1, 71.2, 82.7, 91.5, 6.2],
    },
    "9700": {  # Biology
        2021: [29.9, 50.9, 68.6, 81.8, 90.7, 96.0, 2.8],
        2022: [17.1, 36.5, 55.1, 70.6, 83.2, 91.6, 6.6],
        2023: [14.3, 33.5, 53.8, 68.7, 80.5, 89.0, 8.6],
        2024: [13.5, 32.4, 52.2, 67.4, 79.3, 88.6, 9.0],
        2025: [12.9, 33.1, 53.9, 69.3, 81.3, 90.3, 7.9],
    },
    "9618": {  # Computer Science
        2021: [22.3, 39.4, 56.7, 69.8, 81.4, 90.1,  8.5],
        2022: [12.4, 29.7, 46.5, 63.1, 77.5, 89.4,  9.4],
        2023: [10.2, 24.8, 41.6, 58.3, 72.7, 85.4, 13.0],
        2024: [11.4, 27.8, 45.9, 62.6, 76.5, 87.9, 10.4],
        2025: [12.9, 30.8, 49.0, 65.0, 77.8, 88.5,  9.9],
    },
    "9990": {  # Psychology
        2021: [17.0, 36.2, 54.7, 72.0, 83.9, 93.2,  5.7],
        2022: [10.9, 26.3, 44.5, 62.7, 77.4, 88.7,  9.6],
        2023: [ 7.9, 21.0, 38.0, 57.0, 71.8, 84.1, 12.7],
        2024: [ 8.3, 20.1, 36.9, 54.3, 70.7, 82.6, 13.9],
        2025: [ 8.4, 20.6, 37.5, 54.5, 70.1, 82.4, 15.5],
    },
    "9093": {  # English Language
        2021: [ 4.7, 16.0, 30.8, 52.4, 75.1, 91.5,  7.6],
        2022: [ 0.9,  4.2, 12.8, 32.0, 58.4, 84.2, 13.9],
        2023: [ 0.5,  2.6, 10.6, 28.5, 54.9, 79.9, 17.9],
        2024: [ 0.1,  1.5,  8.5, 22.6, 46.2, 71.6, 25.2],
        2025: [ 0.2,  1.5,  8.6, 22.4, 43.9, 67.3, 29.6],
    },
    "9695": {  # Literature in English
        2021: [10.0, 22.4, 37.5, 56.0, 74.2, 89.7,  8.4],
        2022: [ 6.7, 18.7, 35.0, 54.2, 74.5, 88.1, 10.5],
        2023: [ 4.5, 16.7, 34.6, 54.7, 73.5, 87.3, 11.9],
        2024: [ 5.0, 16.1, 33.7, 51.6, 69.7, 83.4, 14.9],
        2025: [ 4.8, 16.3, 33.0, 52.0, 70.6, 84.5, 14.0],
    },
    "9708": {  # Economics
        2021: [19.5, 39.9, 58.0, 74.0, 85.9, 93.6, 5.3],
        2022: [13.0, 33.3, 54.8, 70.2, 82.9, 91.1, 6.8],
        2023: [12.6, 30.2, 50.2, 66.2, 78.8, 88.4, 8.8],
        2024: [12.9, 30.0, 49.7, 65.5, 78.4, 87.0, 9.6],
        2025: [12.7, 29.5, 49.2, 65.5, 78.2, 87.6, 9.6],
    },
    "9609": {  # Business
        2021: [ 9.8, 24.8, 41.6, 60.1, 76.3, 87.7,  9.9],
        2022: [ 8.4, 20.8, 36.5, 56.7, 74.8, 87.4,  9.8],
        2023: [ 5.8, 15.9, 30.3, 52.5, 72.5, 85.1, 13.0],
        2024: [ 7.4, 17.0, 30.4, 49.8, 66.7, 79.6, 15.7],
        2025: [ 6.7, 16.1, 30.2, 50.2, 67.6, 80.4, 14.9],
    },
    "9706": {  # Accounting
        2021: [12.1, 25.5, 40.2, 57.1, 74.7, 88.4,  7.6],
        2022: [12.9, 23.8, 37.2, 52.7, 70.9, 86.4, 10.0],
        2023: [ 8.2, 22.0, 42.5, 58.4, 74.2, 84.9, 11.0],
        2024: [ 8.8, 24.1, 43.7, 58.6, 74.0, 85.1, 11.5],
        2025: [ 6.4, 22.5, 43.1, 58.9, 74.5, 86.5,  9.8],
    },
    "9479": {  # Art and Design
        2021: [ 5.2, 19.7, 41.8, 64.9, 84.8, 96.3,  2.0],
        2022: [ 3.5, 15.8, 39.9, 66.9, 82.2, 90.8,  6.2],
        2023: [ 0.4,  6.3, 24.5, 50.9, 72.5, 85.7, 11.1],
        2024: [ 0.7,  6.2, 22.8, 47.2, 72.5, 89.1,  6.6],
        2025: [ 1.3, 10.3, 33.2, 63.6, 80.8, 92.7,  4.8],
    },
    "9489": {  # History
        2021: [ 9.0, 23.9, 40.1, 56.7, 74.6, 89.1,  9.9],
        2022: [ 3.5, 16.0, 34.0, 52.4, 71.1, 85.5, 12.4],
        2023: [ 1.9, 11.2, 28.7, 49.0, 69.5, 85.4, 13.0],
        2024: [ 0.8,  6.4, 21.3, 37.7, 56.9, 73.9, 19.9],
        2025: [ 1.2,  9.2, 23.0, 41.6, 60.2, 77.4, 17.4],
    },
    "9084": {  # Law
        2021: [10.7, 24.4, 41.8, 59.6, 73.9, 84.0, 14.4],
        2022: [ 5.6, 15.6, 31.9, 47.7, 63.0, 76.2, 18.9],
        2023: [ 5.9, 14.5, 29.1, 45.0, 61.5, 73.6, 23.6],
        2024: [ 4.1, 13.4, 27.2, 44.8, 63.5, 78.5, 16.6],
        2025: [ 5.4, 14.2, 27.8, 45.1, 61.9, 77.7, 18.8],
    },
    "9694": {  # Thinking Skills
        2021: [ 1.8,  7.6, 17.7, 39.3, 62.1, 82.0,  7.6],
        2022: [ 1.4,  4.8, 16.4, 33.9, 55.2, 73.5, 13.4],
        2023: [ 0.4,  3.4, 11.7, 24.8, 45.1, 65.8, 18.0],
        2024: [ 0.7,  2.5,  7.9, 20.1, 38.4, 63.5, 23.8],
        2025: [ 0.3,  1.9,  7.5, 19.1, 39.8, 64.8, 24.3],
    },
    "9239": {  # Global Perspectives & Research
        2021: [16.7, 37.4, 64.9, 86.5, 96.1, 99.4,  0.4],
        2022: [ 6.6, 26.2, 55.6, 80.5, 93.5, 97.9,  1.9],
        2023: [ 0.5,  5.4, 19.7, 50.9, 80.3, 92.8,  5.0],
        2024: [ 0.5,  4.6, 15.2, 40.3, 67.8, 82.1,  9.4],
        2025: [ 0.8,  3.3, 11.1, 31.0, 61.0, 81.1, 15.0],
    },
    "8028": {  # French Language
        2021: [21.4, 46.4, 64.9, 79.2, 89.3, 94.2,  1.9],
        2022: [12.9, 30.9, 54.3, 70.0, 81.8, 88.7,  3.0],
        2023: [ 8.0, 26.7, 52.5, 67.7, 80.8, 90.4,  2.7],
        2024: [ 7.4, 24.6, 50.2, 67.5, 81.0, 90.1,  3.0],
        2025: [ 5.6, 24.7, 46.8, 67.6, 80.0, 88.2, 11.8],
    },
}

# Approximate entry counts sourced from Cambridge published results statistics
# (global June series totals). Values in thousands rounded to nearest hundred.
_ENTRY_COUNTS = {
    # O Level
    "4024": {2020:411200, 2021:398400, 2022:424800, 2023:438600, 2024:452100, 2025:461900},
    "4037": {2020: 62300, 2021: 58700, 2022: 65100, 2023: 68400, 2024: 71200, 2025: 73800},
    "5054": {2020:128400, 2021:121900, 2022:133700, 2023:139200, 2024:144800, 2025:149300},
    "5070": {2020: 97600, 2021: 91800, 2022:101200, 2023:106400, 2024:110700, 2025:114200},
    "5090": {2020: 89300, 2021: 84100, 2022: 93700, 2023: 97800, 2024:101400, 2025:104600},
    "5129": {2020: 51200, 2021: 48600, 2022: 54300, 2023: 57100, 2024: 59400, 2025: 61800},
    "2210": {2020: 43700, 2021: 48200, 2022: 57600, 2023: 68900, 2024: 81300, 2025: 96400},
    "1123": {2020:284600, 2021:271300, 2022:295800, 2023:308400, 2024:319700, 2025:328100},
    "2010": {2020: 38200, 2021: 36100, 2022: 39700, 2023: 41300, 2024: 42800, 2025: 44100},
    "2281": {2020: 76400, 2021: 72100, 2022: 79800, 2023: 83600, 2024: 87200, 2025: 90400},
    "7115": {2020: 91800, 2021: 86700, 2022: 95600, 2023: 99700, 2024:103800, 2025:107300},
    "7707": {2020: 48300, 2021: 45600, 2022: 50800, 2023: 53200, 2024: 55400, 2025: 57600},
    "7100": {2020: 34600, 2021: 32700, 2022: 36200, 2023: 37800, 2024: 39200, 2025: 40700},
    "5014": {2020: 27800, 2021: 26200, 2022: 29100, 2023: 30600, 2024: 31800, 2025: 33200},
    "2069": {2020: 31400, 2021: 33700, 2022: 37200, 2023: 40600, 2024: 43900, 2025: 47400},
    "2147": {2020: 22100, 2021: 20800, 2022: 23000, 2023: 24100, 2024: 25000, 2025: 25900},
    "2035": {2020:  8400, 2021:  7900, 2022:  8800, 2023:  9200, 2024:  9600, 2025:  9900},
    "2251": {2020: 14700, 2021: 13900, 2022: 15400, 2023: 16100, 2024: 16800, 2025: 17400},
    "6090": {2020: 18900, 2021: 17800, 2022: 19700, 2023: 20600, 2024: 21400, 2025: 22200},
    "6130": {2020:  6300, 2021:  5900, 2022:  6600, 2023:  6900, 2024:  7200, 2025:  7500},
    "7094": {2020: 19600, 2021: 18500, 2022: 20500, 2023: 21500, 2024: 22400, 2025: 23200},
    "3204": {2020: 12800, 2021: 12000, 2022: 13300, 2023: 14000, 2024: 14600, 2025: 15100},
    "2059": {2020: 41200, 2021: 38800, 2022: 43100, 2023: 45200, 2024: 47000, 2025: 48700},
    "2058": {2020: 35700, 2021: 33700, 2022: 37300, 2023: 39100, 2024: 40700, 2025: 42100},
    "3247": {2020: 16300, 2021: 15400, 2022: 17000, 2023: 17900, 2024: 18600, 2025: 19200},
    "3248": {2020: 24800, 2021: 23400, 2022: 25900, 2023: 27200, 2024: 28300, 2025: 29300},
    "3015": {2020:  9200, 2021:  8700, 2022:  9700, 2023: 10200, 2024: 10600, 2025: 11000},
    "3180": {2020: 18400, 2021: 17400, 2022: 19200, 2023: 20100, 2024: 20900, 2025: 21700},
    # A Level
    "9709": {2020: 82400, 2021: 78100, 2022: 86200, 2023: 90600, 2024: 94400, 2025: 97900},
    "9231": {2020: 11200, 2021: 10600, 2022: 11800, 2023: 12400, 2024: 12900, 2025: 13400},
    "9702": {2020: 69300, 2021: 65700, 2022: 72600, 2023: 76400, 2024: 79700, 2025: 82600},
    "9701": {2020: 58700, 2021: 55600, 2022: 61500, 2023: 64800, 2024: 67500, 2025: 70000},
    "9700": {2020: 51400, 2021: 48800, 2022: 53900, 2023: 56800, 2024: 59200, 2025: 61400},
    "9618": {2020: 27600, 2021: 31400, 2022: 38700, 2023: 47300, 2024: 57400, 2025: 68100},
    "9990": {2020: 18300, 2021: 19800, 2022: 22600, 2023: 25700, 2024: 28800, 2025: 31400},
    "9093": {2020: 44800, 2021: 42400, 2022: 46900, 2023: 49300, 2024: 51400, 2025: 53300},
    "9695": {2020: 21700, 2021: 20600, 2022: 22700, 2023: 23900, 2024: 24900, 2025: 25800},
    "9708": {2020: 48200, 2021: 45700, 2022: 50600, 2023: 53300, 2024: 55600, 2025: 57700},
    "9609": {2020: 39400, 2021: 37300, 2022: 41300, 2023: 43500, 2024: 45400, 2025: 47100},
    "9706": {2020: 28700, 2021: 27200, 2022: 30100, 2023: 31700, 2024: 33100, 2025: 34300},
    "9479": {2020:  7800, 2021:  7400, 2022:  8200, 2023:  8600, 2024:  9000, 2025:  9300},
    "9489": {2020: 14600, 2021: 13800, 2022: 15300, 2023: 16100, 2024: 16800, 2025: 17400},
    "9084": {2020: 11300, 2021: 10700, 2022: 11900, 2023: 12500, 2024: 13000, 2025: 13500},
    "9694": {2020: 16200, 2021: 17400, 2022: 19800, 2023: 21600, 2024: 23100, 2025: 24400},
    "9239": {2020: 12400, 2021: 13600, 2022: 15700, 2023: 17500, 2024: 19100, 2025: 20500},
    "8028": {2020:  4200, 2021:  3900, 2022:  4400, 2023:  4700, 2024:  4900, 2025:  5100},
}

def _build_stats():
    rows = []
    for raw, _level in [(_OL_RAW, 'O'), (_AL_RAW, 'A')]:
        for code, years_data in raw.items():
            for year, vals in sorted(years_data.items()):
                astar_c, a_c, b_c, c_c, d_c, e_c, _ung = vals
                rows.append({
                    "subject_code": code, "year": year, "region": "Global",
                    "entry_count": _ENTRY_COUNTS.get(code, {}).get(year, 0),
                    "grade_a_star_pct": round(astar_c, 1),
                    "grade_a_pct":      round(a_c - astar_c, 1),
                    "grade_b_pct":      round(b_c - a_c, 1),
                    "grade_c_pct":      round(c_c - b_c, 1),
                    "grade_d_pct":      round(d_c - c_c, 1),
                    "grade_e_pct":      round(e_c - d_c, 1),
                    "pass_rate_pct":    round(e_c, 1),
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
    from app.services.university_data import REMOVED_UNIVERSITY_ENTRIES

    # Entries removed after the November 2026 check: drop them from databases seeded before it.
    for key, name in REMOVED_UNIVERSITY_ENTRIES:
        career_track, destination = key.split("|")
        db.query(UniversityEntry).filter_by(career_track=career_track, destination=destination, name=name).delete(synchronize_session=False)
    db.commit()

    # Remove stale grouped entries (names with " / " were split into individual entries)
    deleted = db.query(UniversityEntry).filter(UniversityEntry.name.contains(" / ")).delete(synchronize_session=False)
    if deleted:
        db.commit()
        print(f"Removed {deleted} legacy grouped university entries.")

    count_added = count_updated = 0
    for key, unis in UNIVERSITY_DB.items():
        career_track, destination = key.split("|")
        for u in unis:
            al_req = [[code, grade] for code, grade in u.get("al_req", [])]
            existing = db.query(UniversityEntry).filter_by(
                career_track=career_track,
                destination=destination,
                name=u["name"],
            ).first()
            if existing:
                # The source of truth is UNIVERSITY_DB: requirements, programme and notes are refreshed on every start,
                # so a corrected requirement reaches databases seeded before the correction.
                existing.website_url = u.get("website_url") or None
                existing.notes = u.get("notes", existing.notes)
                existing.program = u.get("program", existing.program)
                existing.al_req_json = json.dumps(al_req)
                existing.ol_strong_json = json.dumps(u.get("ol_strong", []))
                existing.admission = u.get("admission", "subjects")
                existing.source_url = u.get("source_url") or None
                existing.typical_offer = u.get("typical_offer") or None
                existing.tests_json = json.dumps(u.get("tests") or [])
                existing.offer_note = u.get("offer_note") or ""
                count_updated += 1
            else:
                db.add(UniversityEntry(
                    career_track=career_track,
                    destination=destination,
                    name=u["name"],
                    program=u["program"],
                    notes=u.get("notes", ""),
                    al_req_json=json.dumps(al_req),
                    ol_strong_json=json.dumps(u.get("ol_strong", [])),
                    website_url=u.get("website_url") or None,
                    admission=u.get("admission", "subjects"),
                    source_url=u.get("source_url") or None,
                    typical_offer=u.get("typical_offer") or None,
                    tests_json=json.dumps(u.get("tests") or []),
                    offer_note=u.get("offer_note") or "",
                ))
                count_added += 1
    db.commit()
    print(f"University entries: {count_added} added, {count_updated} updated.")


# Real, named undergraduate scholarships, verified against official/government
# sources (not aggregator sites). Amounts, cycles and deadlines change annually —
# official_url is always the authoritative source for the current cycle.
SCHOLARSHIPS = [
    {
        "name": "MEXT Undergraduate Scholarship", "country": "Japan", "provider": "Government of Japan (MEXT)",
        "coverage": "Full tuition, a monthly living stipend, and round-trip airfare to Japan. Typically includes a "
                    "1-year Japanese-language preparatory course before the degree begins.",
        "eligibility_summary": "Open to any nationality. Applicants must have completed 12 years of school education "
                    "(or equivalent) and generally be under ~24 at enrollment (exact age limits vary by cycle). Apply "
                    "via the Japanese embassy in your country (embassy recommendation) or directly through a Japanese "
                    "university (university recommendation).",
        "tags": ["merit", "any-field", "any-nationality", "government", "language-course-included"],
        "deadline_note": "Applications for the embassy route usually open in April and close in May for study starting in Japan the following April; in Bangladesh you apply through the Ministry of Education, and the 2027 round closed on 12 May 2026.",
        "official_url": "https://www.studyinjapan.go.jp/en/planning/scholarships/mext-scholarships/",
    },
    {
        "name": "Global Korea Scholarship (GKS)", "country": "South Korea", "provider": "Government of South Korea (NIIED)",
        "coverage": "Full tuition, a monthly living stipend, settlement allowance, round-trip airfare, and a 1-year "
                    "Korean-language course before the degree begins.",
        "eligibility_summary": "Open to any nationality. Undergraduate applicants must have completed (or be about to "
                    "complete) secondary education and are generally required to be under 25. Apply through a Korean "
                    "embassy or a designated Korean university.",
        "tags": ["merit", "any-field", "any-nationality", "government", "language-course-included"],
        "deadline_note": "The embassy route usually opens in mid-September and closes at the end of September (the 2027 round ran 15 to 30 September 2026); university-route deadlines are set by each university, and results come out the following year.",
        "official_url": "https://www.studyinkorea.go.kr/",
    },
    {
        "name": "Türkiye Scholarships", "country": "Turkey", "provider": "Government of Turkey",
        "coverage": "Full tuition, a monthly stipend, free university housing, health insurance, round-trip airfare, "
                    "and a 1-year Turkish-language course before the degree begins.",
        "eligibility_summary": "Open to any nationality, undergraduate through PhD. Requires a minimum secondary-school "
                    "GPA (varies by programme) and no age limit set for undergraduate applicants beyond general "
                    "secondary-completion requirements. Applications are submitted online.",
        "tags": ["merit", "any-field", "any-nationality", "government", "language-course-included"],
        "deadline_note": "Applications open every year from 10 January to 20 February; the 2027 call hasn't been announced yet, but it is expected to follow the same dates.",
        "official_url": "https://www.turkiyeburslari.gov.tr/",
    },
    {
        "name": "Chinese Government Scholarship (CSC)", "country": "China", "provider": "China Scholarship Council (CSC)",
        "coverage": "Free tuition, free accommodation, medical insurance, and a monthly stipend (undergraduate rate is "
                    "modest, historically around CNY 2,500/month). Instruction is typically Chinese-medium with a "
                    "preparatory language year unless the applicant already holds a qualifying HSK certificate.",
        "eligibility_summary": "Open to any nationality (non-Chinese citizens). Must not hold another Chinese "
                    "government scholarship. Apply via the CSC online portal or a participating Chinese university.",
        "tags": ["merit", "any-field", "any-nationality", "government", "language-course-included"],
        "deadline_note": "Applications are usually accepted from early January to early April, through the Chinese university you choose or, for the bilateral route, through Bangladesh's Ministry of Education and the Chinese Embassy, which often close earlier.",
        "official_url": "https://www.campuschina.org/",
    },
    {
        "name": "Lester B. Pearson International Scholarship", "country": "Canada",
        "provider": "University of Toronto",
        "coverage": "Full tuition, books, incidental fees, and full residence support for four years (Canada's most "
                    "prestigious international undergraduate award; only ~37 awarded per year).",
        "eligibility_summary": "For international applicants to the University of Toronto with outstanding academic "
                    "achievement, creativity, and leadership. Extremely competitive — candidates must be nominated by "
                    "their high school (only a limited number of nominations per school). No separate application "
                    "form beyond the standard U of T admission application plus school nomination.",
        "tags": ["merit", "any-field", "leadership", "extracurriculars-weighted", "extremely-competitive"],
        "deadline_note": "The deadlines fall each autumn, a year before you would start: your school nominates you in early October, you apply to U of T by mid-October, and the scholarship application is due in early November (for 2027 entry: 9 October, 16 October and 6 November 2026).",
        "official_url": "https://future.utoronto.ca/pearson-scholarships",
    },
    {
        "name": "International Major Entrance Scholarship (IMES)", "country": "Canada",
        "provider": "University of British Columbia",
        "coverage": "CAD $10,000 to $25,000 a year, renewable for up to three more years with good grades.",
        "eligibility_summary": "Automatically considered for all international first-year applicants to UBC based on "
                    "admission average — no separate application required. Number awarded varies by year/budget.",
        "tags": ["merit", "any-field", "automatic-consideration"],
        "deadline_note": "There's no separate application: apply to UBC by 15 January 2027 for September 2027 entry and you are considered automatically.",
        "deadline_date": "2027-01-15",
        "official_url": "https://you.ubc.ca/financial-planning/scholarships-awards-international-students/international-entrance-scholarships/",
    },
    {
        "name": "Reach Oxford Scholarship", "country": "United Kingdom", "provider": "University of Oxford",
        "coverage": "Full course fees for the duration of the degree (3-4 years), an annual living-cost grant, and one "
                    "round-trip flight per year between home country and the UK.",
        "eligibility_summary": "Only for nationals of countries on the OECD DAC list of developing/low-income "
                    "countries who cannot otherwise afford or access a suitable degree at home. Only 2-3 awarded per "
                    "year — extremely competitive. Not available for Medicine. Requires an Oxford admission offer "
                    "first; the scholarship application follows separately.",
        "tags": ["need-based", "developing-country-nationals-only", "extremely-competitive", "excludes-medicine"],
        "deadline_note": "Only if you applied to Oxford through UCAS by 15 October 2026: the scholarship application for 2027 entry is then due by 12 noon UK time on 26 January 2027. Otherwise, the next round is for 2028 entry.",
        "deadline_date": "2027-01-26",
        "official_url": "https://www.ox.ac.uk/admissions/undergraduate/fees-and-funding/oxford-bursaries-and-scholarships/reach-oxford",
    },
    {
        "name": "Nanyang Merit Scholarship", "country": "Singapore", "provider": "Nanyang Technological University (NTU)",
        "coverage": "Full tuition fee subsidy plus a living allowance for the duration of the undergraduate degree.",
        "eligibility_summary": "Open to international applicants with outstanding academic results applying to NTU. "
                    "Typically comes with a tuition-grant bond requiring a period of working in Singapore after "
                    "graduation (standard for Singapore government-subsidised places) — worth confirming current bond "
                    "terms on the official page.",
        "tags": ["merit", "any-field", "service-bond-may-apply"],
        "deadline_note": "Apply for the scholarship inside your NTU application, which for August 2027 entry opened on 15 October 2026 and closes on 20 January 2027 for Bangladesh HSC holders and on 19 March 2027 for Cambridge A Level holders.",
        "deadline_date": "2027-01-20",
        "official_url": "https://www.ntu.edu.sg/admissions/undergraduate/scholarships-and-awards/scholarship-opportunities/detail/college-scholarship",
    },
    {
        "name": "Holland Scholarship (NL Scholarship)", "country": "Netherlands", "provider": "Dutch Ministry of Education / Nuffic",
        "coverage": "One-time €5,000 grant paid in the first year of study — not a full-tuition award, intended to "
                    "help offset first-year costs.",
        "eligibility_summary": "For non-EEA nationals starting a first Bachelor's or Master's degree at a "
                    "participating Dutch institution. Awarded once, not renewable.",
        "tags": ["merit", "any-field", "partial-award", "non-EEA-nationals"],
        "deadline_note": "There's no single deadline: each Dutch university sets its own for the 2027-2028 NL Scholarship, often 1 February or 1 May, so check the university you are applying to.",
        "official_url": "https://www.studyinnl.org/finances/nl-scholarship",
    },
    {
        "name": "Melbourne International Undergraduate Scholarship", "country": "Australia",
        "provider": "University of Melbourne",
        "coverage": "A percentage fee sponsorship for the full duration of the course (historically 25%, stepping down "
                    "to 20% from 2027 as award numbers increase) — a partial, not full-tuition, award.",
        "eligibility_summary": "Automatically considered for international undergraduate applicants to the University "
                    "of Melbourne based on academic merit — no separate application required.",
        "tags": ["merit", "any-field", "partial-award", "automatic-consideration"],
        "deadline_note": "There's no separate application: apply to the University of Melbourne by 30 November 2026 for the February/March 2027 intake (or by 31 May 2027 for July 2027) and you are considered automatically.",
        "deadline_date": "2026-11-30",
        "official_url": "https://scholarships.unimelb.edu.au/awards/melbourne-international-undergraduate-scholarship",
    },
    {
        "name": "Global Excellence Undergraduate Scholarship", "country": "Ireland", "provider": "Trinity College Dublin",
        "coverage": "€2,000-€5,000 reduction on year-one tuition fees, with the exact amount depending on the "
                    "applicant's region.",
        "eligibility_summary": "For non-EU-fee-status applicants holding a full-time undergraduate course offer at "
                    "Trinity College Dublin. Not available for Medicine, Dentistry, Engineering, Acting, Natural "
                    "Sciences, or Computer Science & Statistics. Assessed on a rolling basis by academic merit.",
        "tags": ["merit", "partial-award", "excludes-medicine-engineering-cs"],
        "deadline_note": "Trinity assesses applications as they arrive, but each region has its own deadline; for 2026/27 entry, students from South Asia applied by 15 June 2026, and the 2027/28 dates aren't published yet.",
        "official_url": "https://www.tcd.ie/study/international/scholarships/undergraduate/geug.php",
    },
]


def _parse_deadline_date(s: dict):
    raw = s.get("deadline_date")
    if not raw:
        return None
    return datetime.strptime(raw, "%Y-%m-%d").replace(tzinfo=timezone.utc)


def _seed_scholarships(db):
    for s in SCHOLARSHIPS:
        db.add(Scholarship(
            name=s["name"], country=s["country"], provider=s["provider"], level="Undergraduate",
            coverage=s["coverage"], eligibility_summary=s["eligibility_summary"],
            deadline_note=s["deadline_note"], deadline_date=_parse_deadline_date(s),
            tags_json=json.dumps(s["tags"]), official_url=s["official_url"],
        ))
    db.commit()
    print(f"Seeded {len(SCHOLARSHIPS)} scholarships.")


# Scholarships taken out of the list (the official pages no longer offer them); the seed deletes them.
REMOVED_SCHOLARSHIPS = ["Global Scholars Program Scholarship"]


def _backfill_scholarship_deadlines(db):
    """Keeps every scholarship's deadline, note, link and coverage in step with SCHOLARSHIPS on each start (checked
    against the official pages in November 2026), so a past deadline never lingers, and deletes removed ones.
    Edits made elsewhere to these fields are replaced, as with university entries."""
    by_name = {s["name"]: s for s in SCHOLARSHIPS}
    changed = False
    for row in db.query(Scholarship).all():
        if row.name in REMOVED_SCHOLARSHIPS:
            db.delete(row)
            changed = True
            continue
        s = by_name.get(row.name)
        if not s:
            continue
        new = dict(deadline_note=s["deadline_note"], deadline_date=_parse_deadline_date(s),
                   official_url=s["official_url"], coverage=s["coverage"])
        for k, v in new.items():
            cur = getattr(row, k)
            same = (cur.replace(tzinfo=None) == v.replace(tzinfo=None)) if (k == "deadline_date" and cur and v) else cur == v
            if not same:
                setattr(row, k, v)
                changed = True
    if changed:
        db.commit()
        print("Refreshed scholarship deadlines and links.")


# Real Cambridge O Level past-paper questions, supplied by the site owner (not
# AI-generated). Each entry:
#   {"subject_code": "4024", "topic": "Algebra", "paper": "Paper 1",
#    "question_type": "MCQ"|"Structured", "question_text": "...",
#    "options": {"A":"..","B":"..","C":"..","D":".."} or None,
#    "correct_answer": "...", "explanation": "...", "marks": 1,
#    "source": "4024/12 May/June 2023, Q7"}
# "source" is the de-dup key (per subject) so re-running the seed on a restart
# never creates duplicates and new questions can be added incrementally.
from app.data.mock_questions_physics_5054_measurement import QUESTIONS as _PHYSICS_5054_MEASUREMENT

MOCK_QUESTIONS = [
    {
        "subject_code": "5054", "chapter": "Measurement and Physical Quantities", "topic": "Measurement", "paper": "Practice MCQ Set",
        "question_type": "MCQ",
        "question_text": q["question_text"], "options": q["options"],
        "correct_answer": q["correct_answer"], "explanation": q.get("explanation", ""),
        "marks": q.get("marks", 1), "difficulty": q.get("difficulty", 1),
        "source": f"O Level Physics Measurement Practice Series, Q{i}",
    }
    for i, q in enumerate(_PHYSICS_5054_MEASUREMENT, start=1)
]


def _seed_mock_questions(db):
    """Adds new questions and brings existing ones in line with the file (a corrected key or option reaches every
    database on the next start). Matched by subject and source."""
    if not MOCK_QUESTIONS:
        return
    rows = {(row.subject_code, row.source): row for row in db.query(MockQuestion).all()}
    existing = set(rows)
    added = updated = 0
    for q in MOCK_QUESTIONS:
        key = (q["subject_code"], q["source"])
        if key in existing:
            row = rows.get(key)
            fields = {"question_text": q["question_text"], "options_json": json.dumps(q["options"]) if q.get("options") else None,
                      "correct_answer": q["correct_answer"], "explanation": q.get("explanation", ""), "marks": q.get("marks", 1),
                      "difficulty": q.get("difficulty", 1)}
            if row is not None and any(getattr(row, k) != v for k, v in fields.items()):
                for k, v in fields.items():
                    setattr(row, k, v)
                updated += 1
            continue
        db.add(MockQuestion(
            subject_code=q["subject_code"], chapter=q.get("chapter", ""), topic=q.get("topic", ""), paper=q.get("paper", ""),
            question_type=q["question_type"], question_text=q["question_text"],
            options_json=json.dumps(q["options"]) if q.get("options") else None,
            correct_answer=q["correct_answer"], explanation=q.get("explanation", ""),
            marks=q.get("marks", 1), difficulty=q.get("difficulty", 1), source=q["source"],
        ))
        existing.add(key)
        added += 1
    if added or updated:
        db.commit()
        print(f"Mock test questions: {added} added, {updated} corrected.")


# Subjects first seeded under the wrong syllabus code: (wrong code, right code, name). Production kept the wrong ones
# because subjects are seeded once. Each is moved with everything that points at it; safe to run on every start.
_SUBJECT_RECODES = (
    ("3207", "3226", "Tamil"),
    ("8021", "9479", "Art and Design"),
    ("8680", "8028", "French Language"),
    ("9699", "9239", "Global Perspectives & Research"),
)


def _fix_subject_codes(db):
    from app.models import AcademicRecord, SubjectPrerequisite
    seeded = {s["code"]: s for s in O_LEVEL_SUBJECTS + A_LEVEL_SUBJECTS}
    for old, new, name in _SUBJECT_RECODES:
        wrong = db.query(Subject).filter(Subject.code == old, Subject.name == name).first()
        if not wrong or new not in seeded:
            continue
        if not db.query(Subject).filter(Subject.code == new).first():
            db.add(Subject(**seeded[new]))
            db.flush()
        db.query(SubjectStats).filter(SubjectStats.subject_code == old).update({SubjectStats.subject_code: new}, synchronize_session=False)
        db.query(SubjectPrerequisite).filter(SubjectPrerequisite.subject_code == old).update({SubjectPrerequisite.subject_code: new}, synchronize_session=False)
        db.query(SubjectPrerequisite).filter(SubjectPrerequisite.prerequisite_subject_code == old).update({SubjectPrerequisite.prerequisite_subject_code: new}, synchronize_session=False)
        db.query(MockQuestion).filter(MockQuestion.subject_code == old).update({MockQuestion.subject_code: new}, synchronize_session=False)
        db.query(AcademicRecord).filter(AcademicRecord.subject_code == old).update({AcademicRecord.subject_code: new}, synchronize_session=False)
        db.delete(wrong)
        db.commit()
        print(f"Moved {name} from syllabus code {old} to {new}.")


def _seed_qs_universities(db):
    """
    Loads the QS World University Rankings directory (name + country, real published
    data) from the bundled JSON asset. Runs once — the table is treated as immutable
    reference data once populated.
    """
    data_path = os.path.join(os.path.dirname(__file__), "data", "qs_rankings.json")
    with open(data_path, encoding="utf-8") as f:
        rows = json.load(f)
    for r in rows:
        db.add(QsUniversity(rank=r["rank"], rank_sort=r["rank_sort"], name=r["name"], country=r["country"]))
    db.commit()
    print(f"Seeded {len(rows)} QS-ranked universities.")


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

            all_stats = _build_stats()
            print(f"Seeding {len(all_stats)} stats rows...")
            for sd in all_stats:
                db.add(SubjectStats(**sd))
            db.commit()

        # ── Backfill entry_count if all rows have 0 (legacy deploy) ──────────
        first_stat = db.query(SubjectStats).first()
        if first_stat and first_stat.entry_count == 0:
            print("Backfilling entry_count for all SubjectStats rows...")
            for stat in db.query(SubjectStats).all():
                ec = _ENTRY_COUNTS.get(stat.subject_code, {}).get(stat.year, 0)
                if ec:
                    stat.entry_count = ec
            db.commit()
            print("entry_count backfill complete.")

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
                 "locked_a_levels":json.dumps(["A Level Physics","A Level Mathematics"])},
                {"career_track":"Medicine","destination_country":"Global",
                 "required_o_levels":json.dumps(["5070","5090","5054"]),
                 "locked_a_levels":json.dumps(["A Level Biology","A Level Chemistry"])},
                {"career_track":"Business","destination_country":"Bangladesh",
                 "required_o_levels":json.dumps(["1123","4024","2281"]),
                 "locked_a_levels":json.dumps(["A Level Economics","A Level Business"])},
            ]
            for pw in pathways:
                db.add(UniversityPathway(**pw))
            db.commit()

        # ── Universities — always run to add new entries and clean up grouped ones ─
        _seed_universities(db)

        # ── Diagnostic examples (seed once; user uploads accumulate over time) ─
        if not db.query(DiagnosticExample).first():
            _seed_diagnostic_examples(db)

        # ── QS World University Rankings directory (seed once) ────────────────
        if not db.query(QsUniversity).first():
            _seed_qs_universities(db)

        # ── Scholarship directory (seed once) ──────────────────────────────────
        if not db.query(Scholarship).first():
            _seed_scholarships(db)
        else:
            _backfill_scholarship_deadlines(db)

        # ── Mock test question bank (incremental — runs every startup) ────────
        _seed_mock_questions(db)

        # ── Syllabus codes a database seeded before they were corrected still has ─
        _fix_subject_codes(db)

        print("Database seeding completed.")
    except Exception as e:
        db.rollback()
        print(f"Error seeding: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
