export type Role = "ADMIN" | "TECHNICAL_MANAGER" | "ANALYST" | "QA_HEAD";

export type ComplianceMode = "NABL_FSSAI" | "PHARMA_CDSCO";

export interface Organization {
  id: string;
  name: string;
  compliance_mode: ComplianceMode;
  nabl_certificate_no?: string | null;
  ulr_format: "16-char" | "17-char" | "26-char";
  mftl_flag: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  organization_id: string;
  full_name: string;
  role: Role;
  email: string;
  created_at: string;
  updated_at: string;
}

export interface AuthSession {
  user: {
    id: string;
    email: string | null;
  } | null;
  organization: Organization | null;
  profile: UserProfile | null;
}