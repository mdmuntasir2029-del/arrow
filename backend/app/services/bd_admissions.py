"""Bangladesh admission rules shown by the HSC Advisor (colleges) and University Checker's HSC mode (universities).

Every entry was checked against an official notice or circular in November 2026 (source_url, session). An entry
marked verdict "unverified" couldn't be confirmed from an official page; the app shows it without a verdict.
Generated from the audit; edit here, not in app.js.

Universities: groups (HSC groups allowed, None for any), ssc_min / hsc_min (each, with the 4th subject),
combined_min (SSC + HSC), checks (HSC subject grade points: "each" subject at least min, or a "total" of those
subjects at least min)."""

CLASS_XI_POLICY = {
    "how_selected_short": "Class XI places go by SSC GPA through xiclassadmission.gov.bd, with no admission test; each college publishes its own minimum. Science SSC students can choose any HSC group; Humanities and Business Studies students choose between those two.",
    "source_url": "https://objectstorage.ap-dcc-gazipur-1.oraclecloud15.com/n/axvjbnqprylg/b/V2Ministry/o/office-shed/2026/8/90585d6b-d242-4024-83eb-cb9377225e3f.pdf"
}

COLLEGES = [
    {
        "name": "Dhaka College (boys only)",
        "groups": {
            "Science": 5.0,
            "Business Studies": 4.75,
            "Humanities": 4.5
        },
        "note": "To apply you need at least GPA 5.00 in Science, 4.75 in Business Studies or 4.50 in Humanities. After that, places go by SSC GPA merit.",
        "verdict": "verified",
        "source_url": "https://dhakacollege.blr1.digitaloceanspaces.com/notice/301569e4f2424473-%E0%A6%8F%E0%A6%95%E0%A6%BE%E0%A6%A6%E0%A6%B6-%E0%A6%B6%E0%A7%8D%E0%A6%B0%E0%A7%87%E0%A6%A3%E0%A6%BF%E0%A6%A4%E0%A7%87-%E0%A6%AD%E0%A6%B0%E0%A7%8D%E0%A6%A4%E0%A6%BF-%E0%A6%AC%E0%A6%BF%E0%A6%9C%E0%A7%8D%E0%A6%9E%E0%A6%AA%E0%A7%8D%E0%A6%A4%E0%A6%BF-%28%E0%A6%B6%E0%A6%BF%E0%A6%95%E0%A7%8D%E0%A6%B7%E0%A6%BE%E0%A6%AC%E0%A6%B0%E0%A7%8D%E0%A6%B7-%E0%A7%A8%E0%A7%A6%E0%A7%A8%E0%A7%AC-%E0%A7%A8%E0%A7%A6%E0%A7%A8%E0%A7%AD%29.pdf",
        "session": "2026-27"
    },
    {
        "name": "Rajshahi College",
        "groups": {
            "Science": 5.0,
            "Business Studies": 4.5,
            "Humanities": 4.5
        },
        "note": "To apply you need at least GPA 5.00 in Science, or 4.50 in Humanities or Business Studies. It has 510 places in all, filled by SSC GPA merit.",
        "verdict": "verified",
        "source_url": "https://rc.gov.bd/notice_panel/rc/upload_notices/IMG_20260831_0002.pdf",
        "session": "2026-27"
    },
    {
        "name": "Notre Dame College, Dhaka",
        "groups": {
            "Science": 5.0,
            "Business Studies": 4.0,
            "Humanities": 3.0
        },
        "note": "The college's own page gives minimums of 5.00 (Science), 4.00 (Business Studies) and 3.00 (Humanities) plus its own admission test, but that page is for 2021-22. Check its 2026 notice.",
        "verdict": "unverified",
        "source_url": "https://www.ndc.edu.bd/admission-information",
        "session": "2021-22 (only figures published on the official site); 2026-27 admission used the college's own portal for 'finally selected' students, with criteria not published there"
    },
    {
        "name": "Viqarunnisa Noon School & College, Dhaka (girls only)",
        "groups": {
            "Science (Bangla medium)": 5.0,
            "Science (English version)": 5.0,
            "Business Studies": 4.5,
            "Humanities": 3.5
        },
        "note": "Girls from other schools need at least GPA 5.00 for Science, 4.50 for Business Studies or 3.50 for Humanities. Its own SSC students need less. English version is open only to students who studied Science in English version.",
        "verdict": "verified",
        "source_url": "https://vnsc.edu.bd/media/368/Scan_20260831.jpg",
        "session": "2026-27"
    },
    {
        "name": "Government City College, Chattogram",
        "groups": {
            "Science": 5.0,
            "Business Studies": 4.0,
            "Humanities": 3.5
        },
        "note": "To apply you need at least GPA 5.00 in Science, 4.00 in Business Studies or 3.50 in Humanities. The afternoon shift has no Science.",
        "verdict": "verified",
        "source_url": "https://gccc.edu.bd/wp-content/uploads/2026/09/XI-Ad.-Notice-2026.pdf",
        "session": "2026-27"
    },
    {
        "name": "Government colleges (district level), in general",
        "groups": {
            "Science": None,
            "Business Studies": None,
            "Humanities": None
        },
        "note": "Every college sets and publishes its own minimum GPA; there is no national 3.5-4.5 range. Check the college's notice or xiclassadmission.gov.bd.",
        "verdict": "verified",
        "source_url": "https://objectstorage.ap-dcc-gazipur-1.oraclecloud15.com/n/axvjbnqprylg/b/V2Ministry/o/office-shed/2026/8/90585d6b-d242-4024-83eb-cb9377225e3f.pdf",
        "session": None
    },
    {
        "name": "Private (non-government) colleges, in general",
        "groups": {
            "Science": None,
            "Business Studies": None,
            "Humanities": None
        },
        "note": "Private colleges admit through the same online system and set their own minimum GPA. Any SSC pass can apply where no minimum is set; the policy has no 'GPA 2.0' rule.",
        "verdict": "verified",
        "source_url": "https://objectstorage.ap-dcc-gazipur-1.oraclecloud15.com/n/axvjbnqprylg/b/V2Ministry/o/office-shed/2026/8/90585d6b-d242-4024-83eb-cb9377225e3f.pdf",
        "session": None
    }
]

HSC_UNIVERSITIES = [
    {
        "name": "BUET",
        "unit": "Engineering, URP and Architecture",
        "badge": "Engineering",
        "groups": [
            "Science"
        ],
        "ssc_min": 4.0,
        "hsc_min": 5.0,
        "combined_min": None,
        "checks": [
            {
                "each": [
                    "Higher Mathematics",
                    "Physics",
                    "Chemistry"
                ],
                "min": 5.0
            }
        ],
        "test": "BUET written admission test (Module A: Higher Maths, Physics, Chemistry, 600 marks; Architecture also sits Module B drawing/visual-spatial, 400 marks). Only the top 10,000 applicants by total HSC marks in Higher Maths, Physics and Chemistry are allowed to sit.",
        "note": "You need SSC GPA 4.00 or more in Science, HSC GPA 5.00 and a 5.00 grade point in each of Higher Maths, Physics and Chemistry; only the top 10,000 by marks in those three subjects can sit the test. SSC 2023 or 2024 with HSC 2026 (or HSC 2025 with a re-scrutinised result after 2 Dec 2025); anyone who sat or qualified for an earlier BUET test cannot apply.",
        "verdict": "verified",
        "source_url": "https://drive.google.com/file/d/1hwU8dKvyGxbaIUBoKaTA_Zd2lnQ_k5KQ/view",
        "session": "2026-27"
    },
    {
        "name": "Dhaka Medical College",
        "unit": "MBBS (government medical colleges)",
        "badge": "Medicine",
        "groups": [
            "Science"
        ],
        "ssc_min": 4.0,
        "hsc_min": 4.0,
        "combined_min": 8.5,
        "checks": [
            {
                "each": [
                    "Biology"
                ],
                "min": 3.5
            }
        ],
        "test": "National MBBS/BDS admission test run by DGME: 100 MCQ (Biology 30, Chemistry 25, Physics 15, English 15, general knowledge 15), 0.25 deducted per wrong answer, pass mark 40. Merit = test mark + SSC GPA x 8 + HSC GPA x 12.",
        "note": "Science in both SSC and HSC with Biology, Physics and Chemistry at HSC; SSC + HSC GPA must total at least 8.50 with neither below 4.00, and HSC Biology at least 3.50. HSC 2024 or 2025 only (SSC before 2022 not allowed); 2024 passers lose 3 marks. Students from small ethnic groups need total 8.00 and 3.50 in each. 5,100 government MBBS seats; Dhaka Medical has 225.",
        "verdict": "verified",
        "source_url": "http://dgme.teletalk.com.bd/mbbs/docs/instructions.pdf",
        "session": "2025-26"
    },
    {
        "name": "Private Medical Colleges",
        "unit": "MBBS (non-government medical colleges)",
        "badge": "Medicine",
        "groups": [
            "Science"
        ],
        "ssc_min": 4.0,
        "hsc_min": 4.0,
        "combined_min": 8.5,
        "checks": [
            {
                "each": [
                    "Biology"
                ],
                "min": 3.5
            }
        ],
        "test": "Same national MBBS/BDS admission test (DGME); private colleges admit from its merit list (pass mark 40/100).",
        "note": "Same minimums as government colleges: total SSC + HSC GPA 8.50, neither below 4.00, HSC Biology 3.50, and a pass (40/100) in the one national medical test; private colleges then admit in merit order.",
        "verdict": "verified",
        "source_url": "http://dgme.teletalk.com.bd/mbbs/docs/instructions.pdf",
        "session": "2025-26"
    },
    {
        "name": "KUET",
        "unit": "B.Sc. Engineering, BURP, B.Arch",
        "badge": "Engineering",
        "groups": [
            "Science"
        ],
        "ssc_min": 4.0,
        "hsc_min": None,
        "combined_min": None,
        "checks": [
            {
                "total": [
                    "Higher Mathematics",
                    "Physics",
                    "Chemistry",
                    "English"
                ],
                "min": 16.0
            }
        ],
        "test": "KUET MCQ admission test, 500 marks (Maths, Physics, Chemistry 150 each, English 50), 8 Jan 2027. Every valid applicant may sit.",
        "note": "SSC 2023 or 2024 with GPA 4.00 or more, HSC 2026, and grade points in HSC Maths, Physics, Chemistry and English adding up to at least 16.00 (Biomedical Engineering also needs 4.00 in Biology). 1,105 seats.",
        "verdict": "verified",
        "source_url": "https://admission.kuet.ac.bd/notices/1.UG-Admission-2026-Circular.pdf",
        "session": "2026-27"
    },
    {
        "name": "RUET",
        "unit": "B.Sc. Engineering, BURP, B.Arch",
        "badge": "Engineering",
        "groups": [
            "Science"
        ],
        "ssc_min": 4.0,
        "hsc_min": None,
        "combined_min": None,
        "checks": [
            {
                "total": [
                    "Higher Mathematics",
                    "Physics",
                    "Chemistry"
                ],
                "min": 14.0
            }
        ],
        "test": "RUET MCQ admission test (Architecture also freehand drawing and visual-spatial). Only the top 19,000 applicants by total grade points in HSC Higher Maths, Physics and Chemistry may sit.",
        "note": "SSC 2022 or 2023 with GPA 4.00 or more, HSC 2025, and grade points in Higher Maths, Physics and Chemistry adding up to at least 14.00; the top 19,000 by those grade points sit the test. The 2026-27 circular was not yet published.",
        "verdict": "verified",
        "source_url": "https://admission.ruet.ac.bd/notices/prospectus/en-prospectus-2025-26.pdf",
        "session": "2025-26"
    },
    {
        "name": "CUET",
        "unit": "B.Sc. Engineering, BURP, B.Arch",
        "badge": "Engineering",
        "groups": [
            "Science"
        ],
        "ssc_min": None,
        "hsc_min": None,
        "combined_min": None,
        "checks": [],
        "test": "CUET admission test",
        "note": "CUET's admission portal (admissioncuet.ac.bd) could not be reached and cuet.ac.bd says no admission test is scheduled yet, so its HSC requirements could not be confirmed. Check its own circular.",
        "verdict": "unverified",
        "source_url": "https://cuet.ac.bd/admission",
        "session": None
    },
    {
        "name": "University of Dhaka",
        "unit": "Science unit (Science group)",
        "badge": "Science",
        "groups": [
            "Science"
        ],
        "ssc_min": 3.5,
        "hsc_min": 3.5,
        "combined_min": 8.0,
        "checks": [],
        "test": "DU Science unit admission test, 12 Dec 2026. Subjects you can be offered depend on the department's own conditions (section 19 of the guide).",
        "note": "SSC 2021-2024 and HSC 2026; GPA with the 4th subject at least 3.50 in each and 8.00 in total.",
        "verdict": "verified",
        "source_url": "https://admission.eis.du.ac.bd/en/b45de047fde97gsg488cadae3cfe8e88dc01",
        "session": "2026-27"
    },
    {
        "name": "University of Dhaka",
        "unit": "Science unit (Humanities or Business group)",
        "badge": "Science",
        "groups": [
            "Humanities",
            "Business Studies"
        ],
        "ssc_min": 3.0,
        "hsc_min": 3.0,
        "combined_min": 7.5,
        "checks": [],
        "test": "DU Science unit admission test, 12 Dec 2026.",
        "note": "Humanities and Business students can also apply to the Science unit with GPA (with 4th subject) at least 3.00 in each and 7.50 in total, but only a few departments (e.g. Mathematics, Statistics, Psychology) keep seats for them.",
        "verdict": "verified",
        "source_url": "https://admission.eis.du.ac.bd/en/b45de047fde97gsg488cadae3cfe8e88dc01",
        "session": "2026-27"
    },
    {
        "name": "University of Dhaka",
        "unit": "Business Studies unit (Business Studies group)",
        "badge": "Business",
        "groups": [
            "Business Studies"
        ],
        "ssc_min": 3.0,
        "hsc_min": 3.0,
        "combined_min": 7.5,
        "checks": [],
        "test": "DU Business Studies unit admission test, 26 Dec 2026.",
        "note": "HSC 2026 only; GPA with the 4th subject at least 3.00 in each and 7.50 in total.",
        "verdict": "verified",
        "source_url": "https://admission.eis.du.ac.bd/en/b45de047fde9788cad5h6esae3cfe8e88dc03",
        "session": "2026-27"
    },
    {
        "name": "University of Dhaka",
        "unit": "Business Studies unit (Science group)",
        "badge": "Business",
        "groups": [
            "Science"
        ],
        "ssc_min": 3.5,
        "hsc_min": 3.5,
        "combined_min": 8.0,
        "checks": [
            {
                "each": [
                    "Higher Mathematics"
                ],
                "min": 3.5
            }
        ],
        "test": "DU Business Studies unit admission test, 26 Dec 2026.",
        "note": "HSC 2026 only; GPA with the 4th subject at least 3.50 in each and 8.00 in total, and HSC Mathematics (compulsory or optional) at 3.50 or more.",
        "verdict": "verified",
        "source_url": "https://admission.eis.du.ac.bd/en/b45de047fde9788cad5h6esae3cfe8e88dc03",
        "session": "2026-27"
    },
    {
        "name": "University of Dhaka",
        "unit": "Business Studies unit (Humanities group)",
        "badge": "Business",
        "groups": [
            "Humanities"
        ],
        "ssc_min": 3.0,
        "hsc_min": 3.0,
        "combined_min": 7.5,
        "checks": [
            {
                "each": [
                    "Economics"
                ],
                "min": 3.0
            }
        ],
        "test": "DU Business Studies unit admission test, 26 Dec 2026.",
        "note": "HSC 2026 only; GPA with the 4th subject at least 3.00 in each and 7.50 in total, and HSC Economics (compulsory or optional) at 3.00 or more.",
        "verdict": "verified",
        "source_url": "https://admission.eis.du.ac.bd/en/b45de047fde9788cad5h6esae3cfe8e88dc03",
        "session": "2026-27"
    },
    {
        "name": "University of Dhaka",
        "unit": "Arts, Law and Social Science unit (Humanities group)",
        "badge": "Arts",
        "groups": [
            "Humanities"
        ],
        "ssc_min": 3.0,
        "hsc_min": 3.0,
        "combined_min": 7.5,
        "checks": [],
        "test": "DU Arts, Law and Social Science unit admission test, 19 Dec 2026.",
        "note": "SSC 2021 or later and HSC 2026; GPA with the 4th subject at least 3.00 in each and 7.50 in total. Departments can add their own conditions.",
        "verdict": "verified",
        "source_url": "https://admission.eis.du.ac.bd/en/b45de047fde9788c53fradae3cfe8e88dc02",
        "session": "2026-27"
    },
    {
        "name": "University of Dhaka",
        "unit": "Arts, Law and Social Science unit (Science group)",
        "badge": "Arts",
        "groups": [
            "Science"
        ],
        "ssc_min": 3.5,
        "hsc_min": 3.5,
        "combined_min": 8.0,
        "checks": [],
        "test": "DU Arts, Law and Social Science unit admission test, 19 Dec 2026.",
        "note": "SSC 2021 or later and HSC 2026; GPA with the 4th subject at least 3.50 in each and 8.00 in total.",
        "verdict": "verified",
        "source_url": "https://admission.eis.du.ac.bd/en/b45de047fde9788c53fradae3cfe8e88dc02",
        "session": "2026-27"
    },
    {
        "name": "University of Dhaka",
        "unit": "Arts, Law and Social Science unit (Business Studies group)",
        "badge": "Arts",
        "groups": [
            "Business Studies"
        ],
        "ssc_min": 3.0,
        "hsc_min": 3.0,
        "combined_min": 7.5,
        "checks": [],
        "test": "DU Arts, Law and Social Science unit admission test, 19 Dec 2026.",
        "note": "SSC 2021 or later and HSC 2026; GPA with the 4th subject at least 3.00 in each and 7.50 in total.",
        "verdict": "verified",
        "source_url": "https://admission.eis.du.ac.bd/en/b45de047fde9788c53fradae3cfe8e88dc02",
        "session": "2026-27"
    },
    {
        "name": "University of Chittagong",
        "unit": None,
        "badge": "Public University",
        "groups": None,
        "ssc_min": None,
        "hsc_min": None,
        "combined_min": None,
        "checks": [],
        "test": "CU unit admission tests (A, B, C, D and sub-units), from 29 Jan 2027",
        "note": "CU's admission site (admission.cu.ac.bd) refused or could not be reached, so its 2026-27 GPA minimums could not be confirmed. Check its own admission guide.",
        "verdict": "unverified",
        "source_url": "https://admission.cu.ac.bd/",
        "session": "2026-27"
    },
    {
        "name": "University of Rajshahi",
        "unit": "Units A, B, C (Science group)",
        "badge": "Public University",
        "groups": [
            "Science"
        ],
        "ssc_min": 3.5,
        "hsc_min": 3.5,
        "combined_min": 7.5,
        "checks": [],
        "test": "RU unit test: 100 MCQ, 0.25 deducted per wrong answer, pass mark 40 (Unit B 12 Feb, Unit C 13 Feb, Unit A 20 Feb 2027). Units and departments add their own conditions.",
        "note": "HSC 2025 or 2026; GPA with the 4th subject at least 3.50 in each and 7.50 in total. You may apply to any of units A, B and C; your own group's minimum applies.",
        "verdict": "verified",
        "source_url": "https://admstorage.ru.ac.bd/storage/files/u2h3qHRPTL7pvazKJRwKkar3ZiU7J0nF_1794712872.pdf",
        "session": "2026-27"
    },
    {
        "name": "University of Rajshahi",
        "unit": "Units A, B, C (Humanities or Business group)",
        "badge": "Public University",
        "groups": [
            "Humanities",
            "Business Studies"
        ],
        "ssc_min": 3.0,
        "hsc_min": 3.0,
        "combined_min": 6.5,
        "checks": [],
        "test": "RU unit test: 100 MCQ, pass mark 40. Units and departments add their own conditions.",
        "note": "HSC 2025 or 2026; GPA with the 4th subject at least 3.00 in each and 6.50 in total.",
        "verdict": "verified",
        "source_url": "https://admstorage.ru.ac.bd/storage/files/u2h3qHRPTL7pvazKJRwKkar3ZiU7J0nF_1794712872.pdf",
        "session": "2026-27"
    },
    {
        "name": "Jahangirnagar University",
        "unit": "A unit (Mathematical and Physical Sciences, IIT)",
        "badge": "Science",
        "groups": None,
        "ssc_min": 3.5,
        "hsc_min": 3.5,
        "combined_min": 7.5,
        "checks": [],
        "test": "JU A unit admission test, between 10 and 21 Jan 2027. Departments set their own subject conditions.",
        "note": "SSC 2023 or 2024 and HSC 2025 or 2026; GPA with the 4th subject at least 3.50 in each and 7.50 in total.",
        "verdict": "verified",
        "source_url": "https://juadmission.org/circular/JU_Admission_Circular_2026-27.pdf",
        "session": "2026-27"
    },
    {
        "name": "Jahangirnagar University",
        "unit": "D unit (Biological Sciences)",
        "badge": "Science",
        "groups": None,
        "ssc_min": 3.5,
        "hsc_min": 3.5,
        "combined_min": 8.0,
        "checks": [],
        "test": "JU D unit admission test, between 10 and 21 Jan 2027.",
        "note": "SSC 2023 or 2024 and HSC 2025 or 2026; GPA with the 4th subject at least 3.50 in each and 8.00 in total.",
        "verdict": "verified",
        "source_url": "https://juadmission.org/circular/JU_Admission_Circular_2026-27.pdf",
        "session": "2026-27"
    },
    {
        "name": "Jahangirnagar University",
        "unit": "E unit (Business Studies) and IBA-JU (Science group)",
        "badge": "Business",
        "groups": [
            "Science"
        ],
        "ssc_min": 3.5,
        "hsc_min": 3.5,
        "combined_min": 7.5,
        "checks": [],
        "test": "JU E unit / IBA-JU admission test, between 10 and 21 Jan 2027.",
        "note": "SSC 2023 or 2024 and HSC 2025 or 2026; GPA with the 4th subject at least 3.50 in each and 7.50 in total.",
        "verdict": "verified",
        "source_url": "https://juadmission.org/circular/JU_Admission_Circular_2026-27.pdf",
        "session": "2026-27"
    },
    {
        "name": "Jahangirnagar University",
        "unit": "E unit (Business Studies) and IBA-JU (other groups)",
        "badge": "Business",
        "groups": [
            "Humanities",
            "Business Studies"
        ],
        "ssc_min": 3.0,
        "hsc_min": 3.0,
        "combined_min": 6.5,
        "checks": [],
        "test": "JU E unit / IBA-JU admission test, between 10 and 21 Jan 2027.",
        "note": "SSC 2023 or 2024 and HSC 2025 or 2026; GPA with the 4th subject at least 3.00 in each and 6.50 in total.",
        "verdict": "verified",
        "source_url": "https://juadmission.org/circular/JU_Admission_Circular_2026-27.pdf",
        "session": "2026-27"
    },
    {
        "name": "Jahangirnagar University",
        "unit": "C unit (Arts and Humanities), Humanities group",
        "badge": "Arts",
        "groups": [
            "Humanities"
        ],
        "ssc_min": 3.0,
        "hsc_min": 3.0,
        "combined_min": 6.5,
        "checks": [],
        "test": "JU C unit admission test, between 10 and 21 Jan 2027.",
        "note": "SSC 2023 or 2024 and HSC 2025 or 2026; GPA with the 4th subject at least 3.00 in each and 6.50 in total (Science and Business students need 3.50 each and 7.50).",
        "verdict": "verified",
        "source_url": "https://juadmission.org/circular/JU_Admission_Circular_2026-27.pdf",
        "session": "2026-27"
    },
    {
        "name": "North South University (NSU)",
        "unit": None,
        "badge": "Private University",
        "groups": None,
        "ssc_min": 3.5,
        "hsc_min": 3.5,
        "combined_min": 8.0,
        "checks": [],
        "test": "NSU admission test (not described on the eligibility page)",
        "note": "SSC + HSC GPA at least 8.00 with 3.50 or more in each; CSE, EEE and Civil also need B in HSC Maths and Physics, and Pharmacy, Biochemistry and Architecture have their own subject rules.",
        "verdict": "verified",
        "source_url": "https://institutions.northsouth.edu/oea/eligibility-application/",
        "session": "current (page undated)"
    },
    {
        "name": "BRAC University",
        "unit": None,
        "badge": "Private University",
        "groups": None,
        "ssc_min": 3.5,
        "hsc_min": 3.5,
        "combined_min": None,
        "checks": [],
        "test": "BRAC University admission test",
        "note": "BRAC's admission pages refused automated access; the brochure on bracu.ac.bd (undated, written for a 2024 intake) asks for GPA 3.50 in each of SSC and HSC including the 4th subject, and HSC passed in the current or previous year.",
        "verdict": "unverified",
        "source_url": "https://www.bracu.ac.bd/sites/default/files/admission/flyer/Admission%20brochure_(UG).pdf",
        "session": None
    },
    {
        "name": "Independent University, Bangladesh (IUB)",
        "unit": None,
        "badge": "Private University",
        "groups": None,
        "ssc_min": 3.0,
        "hsc_min": 3.0,
        "combined_min": 7.0,
        "checks": [],
        "test": "IUB admission test (can be waived only for transfer students with 30+ credits and CGPA above 3.00)",
        "note": "GPA at least 3.00 in each of SSC and HSC and 7.00 in total. Engineering programmes may ask for more in Maths and Physics; check the school's page.",
        "verdict": "verified",
        "source_url": "https://ar.iub.edu.bd/xmlui/bitstream/handle/11348/1600/green-book-autumn-2026.pdf?sequence=1",
        "session": "Autumn 2026"
    },
    {
        "name": "American International University-Bangladesh (AIUB)",
        "unit": None,
        "badge": "Private University",
        "groups": None,
        "ssc_min": 2.5,
        "hsc_min": 2.5,
        "combined_min": 5.0,
        "checks": [],
        "test": "AIUB on-campus written admission test",
        "note": "GPA at least 2.50 in each of SSC and HSC and 5.00 in total; engineering, architecture and computer science need a Science background with Maths at HSC; Pharmacy needs 8.00 total and 3.50 each.",
        "verdict": "verified",
        "source_url": "https://www.aiub.edu/admission",
        "session": "Spring 2026-27"
    },
    {
        "name": "United International University (UIU)",
        "unit": None,
        "badge": "Private University",
        "groups": None,
        "ssc_min": 2.5,
        "hsc_min": 2.5,
        "combined_min": None,
        "checks": [],
        "test": "UIU written test and interview (interview only with HSC GPA 5.00 or SAT 1000+)",
        "note": "GPA at least 2.50 in each of SSC and HSC; a GPA of 2.00 in one is accepted if the two total 6.00 or more. HSC must be within the last five years.",
        "verdict": "verified",
        "source_url": "https://uiu.ac.bd/admission/admission-requirements/",
        "session": "Spring 2027"
    },
    {
        "name": "East West University (EWU)",
        "unit": None,
        "badge": "Private University",
        "groups": None,
        "ssc_min": 3.0,
        "hsc_min": 3.0,
        "combined_min": None,
        "checks": [],
        "test": "EWU written admission test (selection: 75% test, 10% SSC, 15% HSC)",
        "note": "GPA at least 3.00 in each of SSC and HSC (all programmes except Pharmacy, which needs 8.00 total and 3.50 each in Science).",
        "verdict": "verified",
        "source_url": "https://admission.ewubd.edu/index.php?documentid=admissioneligibility.php",
        "session": "current (page undated)"
    },
    {
        "name": "Daffodil International University (DIU)",
        "unit": None,
        "badge": "Private University",
        "groups": None,
        "ssc_min": 2.5,
        "hsc_min": 2.5,
        "combined_min": None,
        "checks": [],
        "test": "DIU admission test",
        "note": "DIU's department pages load their text by script and could not be read; search copies of them show GPA 2.50 in each of SSC and HSC, with Science and Maths/Physics for computing and engineering.",
        "verdict": "unverified",
        "source_url": "https://daffodilvarsity.edu.bd/admission",
        "session": None
    },
    {
        "name": "MIST",
        "unit": "Unit A (Engineering and Architecture)",
        "badge": "Engineering",
        "groups": [
            "Science"
        ],
        "ssc_min": None,
        "hsc_min": None,
        "combined_min": None,
        "checks": [
            {
                "total": [
                    "Higher Mathematics",
                    "Physics",
                    "Chemistry",
                    "English"
                ],
                "min": 18.0
            }
        ],
        "test": "MIST written admission test (merit: test 60%, HSC Maths/Physics/Chemistry 20%, SSC Maths/Physics/Chemistry 20%)",
        "note": "MIST's circular could not be opened (certificate error); a search copy of its 2026 notice says HSC 2024 or 2025 with at least 18 grade points in Maths, Physics, Chemistry and English.",
        "verdict": "unverified",
        "source_url": "https://mist.ac.bd/storage/files/MIST%20Admission%20Notice-2026-2.pdf",
        "session": "2025-26"
    }
]
