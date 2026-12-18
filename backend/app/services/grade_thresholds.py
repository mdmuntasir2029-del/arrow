"""
Cambridge grade thresholds for complete past papers, used by the Grade Tracker (grade_service.py).

Every number is copied from Cambridge's own grade threshold PDF for that session (source_url), checked by the
owner before it was committed. Nothing here is estimated: a session or component that isn't listed gets no grade.
Component tables list A to E only; Cambridge gives no A* for a single component.

Each component is (maximum raw mark, minimum raw marks for A, B, C, D, E). Paper 2's maximum was 75 and papers 3
and 4's 30 until 2022; from summer 2023 they are 80 and 40, so each session carries its own maxima.
"""

THRESHOLDS = {
    "5054": {
        "s26": {  # May/June 2026
            "source_url": "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/5054_s26_gt.pdf",
            "components": {
                "11": (40, (29, 24, 18, 16, 15)),
                "12": (40, (31, 25, 19, 17, 16)),
                "21": (80, (48, 34, 21, 16, 11)),
                "22": (80, (49, 36, 21, 17, 11)),
                "32": (40, (29, 23, 18, 15, 13)),
                "41": (40, (28, 22, 17, 14, 11)),
                "42": (40, (29, 22, 16, 13, 10)),
                "50": (90, (69, 60, 51, 42, 33)),
            },
        },
        "w25": {  # Oct/Nov 2025
            "source_url": "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/5054_w25_gt.pdf",
            "components": {
                "11": (40, (29, 25, 21, 17, 14)),
                "12": (40, (30, 26, 22, 18, 14)),
                "21": (80, (47, 36, 26, 21, 14)),
                "22": (80, (48, 38, 27, 21, 14)),
                "31": (40, (28, 23, 18, 14, 11)),
                "32": (40, (31, 26, 22, 18, 15)),
                "41": (40, (30, 24, 18, 14, 10)),
                "42": (40, (30, 24, 18, 14, 10)),
            },
        },
        "s25": {  # May/June 2025
            "source_url": "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/5054_s25_gt.pdf",
            "components": {
                "11": (40, (28, 23, 17, 15, 14)),
                "12": (40, (28, 23, 17, 15, 14)),
                "21": (80, (46, 34, 23, 18, 13)),
                "22": (80, (48, 35, 23, 18, 13)),
                "31": (40, (25, 20, 15, 13, 10)),
                "32": (40, (26, 21, 16, 13, 10)),
                "41": (40, (28, 22, 17, 14, 11)),
                "42": (40, (28, 22, 17, 14, 11)),
            },
        },
        "w24": {  # Oct/Nov 2024
            "source_url": "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/5054_w24_gt.pdf",
            "components": {
                "11": (40, (28, 23, 19, 16, 14)),
                "12": (40, (28, 25, 19, 16, 14)),
                "21": (80, (46, 35, 22, 18, 12)),
                "22": (80, (48, 34, 21, 17, 12)),
                "31": (40, (24, 20, 16, 14, 12)),
                "32": (40, (27, 22, 18, 16, 14)),
                "41": (40, (27, 21, 16, 13, 11)),
                "42": (40, (27, 21, 16, 14, 11)),
            },
        },
        "s24": {  # May/June 2024
            "source_url": "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/5054_s24_gt.pdf",
            "components": {
                "11": (40, (29, 24, 19, 17, 15)),
                "12": (40, (31, 25, 20, 18, 15)),
                "21": (80, (45, 34, 21, 16, 12)),
                "22": (80, (44, 32, 19, 15, 12)),
                "31": (40, (27, 22, 18, 15, 12)),
                "32": (40, (27, 22, 18, 15, 12)),
                "41": (40, (27, 21, 16, 13, 10)),
                "42": (40, (27, 21, 16, 13, 10)),
            },
        },
        "w23": {  # Oct/Nov 2023
            "source_url": "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/5054_w23_gt.pdf",
            "components": {
                "11": (40, (27, 22, 18, 16, 15)),
                "12": (40, (26, 22, 17, 15, 12)),
                "21": (80, (47, 37, 25, 20, 13)),
                "22": (80, (46, 34, 21, 17, 12)),
                "31": (40, (24, 20, 16, 13, 10)),
                "32": (40, (27, 23, 19, 16, 14)),
                "41": (40, (24, 19, 15, 12, 10)),
                "42": (40, (27, 21, 16, 13, 10)),
            },
        },
        "s23": {  # May/June 2023
            "source_url": "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/5054_s23_gt.pdf",
            "components": {
                "11": (40, (29, 24, 20, 18, 16)),
                "12": (40, (29, 23, 17, 15, 12)),
                "21": (80, (45, 35, 24, 19, 15)),
                "22": (80, (41, 29, 17, 12, 8)),
                "31": (40, (23, 18, 13, 11, 9)),
                "32": (40, (23, 18, 13, 11, 9)),
                "41": (40, (25, 21, 17, 15, 13)),
                "42": (40, (30, 25, 20, 17, 15)),
            },
        },
        "w22": {  # Oct/Nov 2022
            "source_url": "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/5054_w22_gt.pdf",
            "components": {
                "11": (40, (28, 23, 18, 16, 14)),
                "12": (40, (27, 22, 18, 16, 14)),
                "21": (75, (42, 33, 23, 18, 13)),
                "22": (75, (42, 33, 23, 18, 13)),
                "31": (30, (18, 15, 13, 11, 10)),
                "32": (30, (18, 15, 13, 12, 11)),
                "41": (30, (22, 18, 15, 13, 11)),
                "42": (30, (23, 19, 15, 13, 11)),
            },
        },
    },
}
