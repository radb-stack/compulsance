{\rtf1\ansi\ansicpg1252\cocoartf2909
\cocoatextscaling0\cocoaplatform0{\fonttbl\f0\fswiss\fcharset0 Helvetica;}
{\colortbl;\red255\green255\blue255;}
{\*\expandedcolortbl;;}
\paperw11900\paperh16840\margl1440\margr1440\vieww11520\viewh8400\viewkind0
\pard\tx720\tx1440\tx2160\tx2880\tx3600\tx4320\tx5040\tx5760\tx6480\tx7200\tx7920\tx8640\pardirnatural\partightenfactor0

\f0\fs24 \cf0 # PROJECT SPECIFICATION: Dual-Track Lab Compliance & LIMS SaaS\
\
## 1. TECH STACK & ARCHITECTURE RULES (STRICT)\
- Framework: Next.js (App Router), TypeScript, Tailwind CSS, Lucide Icons.\
- Backend & Auth: Supabase (`@supabase/supabase-js` and `@supabase/ssr`).\
- Architecture: Multi-tenant B2B SaaS isolated by `organization_id`.\
- Anti-Loop Rule: Never modify existing working pages or database schemas unless explicitly instructed. Keep all components modular.\
\
## 2. DUAL-TRACK COMPLIANCE MODES\
- Track 1 (`NABL_FSSAI`): ISO/IEC 17025, NABL 127/131/163, FSSAI, BIS IS 14543:2024, APEDA.\
- Track 2 (`PHARMA_CDSCO`): CDSCO Form 39/MD-39, Schedule M, GAMP-5, IT Act 2000 / 21 CFR Part 11.\
- MVP Priority: Build Track 1 (`NABL_FSSAI`) workflows first while preserving Track 2 database fields.\
\
## 3. CORE 8-STEP WORKFLOW\
1. **Auth & RBAC:** Individual user logins only (no shared IDs). Roles: `ADMIN`, `TECHNICAL_MANAGER`, `ANALYST`, `QA_HEAD`. Enforce 15-minute inactivity auto-logout.\
2. **Org & Regulatory Profile:** Store NABL Certificate No., ULR format (`16-char`, `17-char`, `26-char`), Mobile Food Lab (MFTL) flag, and transition dates.\
3. **Dynamic Spec & Method Master:** Test parameters with Min/Max limits, Measurement Uncertainty (MU), Accredited vs. Non-Accredited flag, and Indian Standard references (e.g., IS 10500, IS 14543).\
4. **Sample Inwarding & ULR Engine:** Auto-generate sequential ULR (`NABLTMYYSCXXXXX`). Auto-split samples containing both Accredited and Non-Accredited tests into separate sub-reports. Check tamper seal and holding-time validity.\
5. **Blind Bench & QC Gates:** Hide client name/details from Analysts (show Blind Sample ID only). Block result entry if assigned instrument calibration date is expired. Auto-trigger `OOS_CAPA` lock if entered value falls outside Spec Master Min/Max limits.\
6. **Dual Review & E-Sign Lock:** Technical Manager (TM) reviews results. Approval requires password/PIN re-authentication (IT Act 2000). Upon approval, generate a SHA-256 hash of report data, lock record permanently (`LOCKED`), and generate a public verification URL.\
7. **Statutory Portal & Dispatch:** Render printable Certificate of Analysis (COA) PDF with embedded QR code, ULR, NABL symbol/disclaimer rules, and public verification route `/verify/[hash]`.\
8. **Archival & Audit Vault:** Immutable ALCOA++ audit trail (`audit_logs` table recording who, when, old value, new value, and mandatory reason for edit). 5-year retention lock + 1-click Assessor ZIP export.\
}