export type Role = "PLATFORM_ADMIN" | "ADMIN" | "TRAINER" | "USER";

export type Principal = {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  role: Role;
  gymId: string | null;
  gymCode?: string | null;
  gymName: string | null;
  gymTimezone: string | null;
  memberCode?: string | null;
  trainerCode?: string | null;
  feeId: string | null;
};
