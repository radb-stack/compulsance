export type Role = "ADMIN" | "TECHNICAL_MANAGER" | "ANALYST" | "QA_HEAD";

export type ComplianceMode = "NABL_FSSAI" | "PHARMA_CDSCO";

export interface Organization {
  id: string;
  name: string;
  compliance_mode: ComplianceMode;
  nabl_cert_no?: string | null;
  nabl_certificate_no?: string | null;
  fssai_license_no?: string | null;
  cdsco_reg_no?: string | null;
  ulr_format: "16-char" | "17-char" | "26-char";
  is_mobile_lab?: boolean;
  mftl_flag?: boolean;
  subdomain_slug?: string | null;
  transition_deadline?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface UserProfile {
  id: string;
  organization_id: string;
  full_name: string;
  role: Role;
  email: string;
  esign_pin_hash?: string | null;
  is_active?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface AuthSession {
  user: {
    id: string;
    email?: string | null;
  } | null;
  organization: Organization | null;
  profile: UserProfile | null;
}