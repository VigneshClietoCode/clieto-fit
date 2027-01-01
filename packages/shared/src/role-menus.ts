export const ROLE_MENUS = {
  ADMIN: [
    { id: "overview", label: "Overview", icon: "⌂" },
    { id: "members", label: "Member Management", icon: "◎" },
    { id: "trainer-management", label: "Trainer Management", icon: "♟" },
    { id: "shift-management", label: "Assign Trainer", icon: "◷" },
    { id: "member-shift-management", label: "Member Shift Management", icon: "◷" },
    { id: "gym-platform-plan", label: "Platform subscription", icon: "▣" },
    { id: "membership-plans", label: "Membership plans", icon: "▦" },
    { id: "client-subscriptions", label: "Membership subscriptions", icon: "▤" },
    { id: "gym-payments", label: "Payments & receipts", icon: "＄" },
    { id: "monthly-revenue", label: "Monthly Revenue", icon: "▤" },
    { id: "expenditure-management", label: "Expenditure Management", icon: "◫" },
    { id: "training", label: "Training plans", icon: "↗" },
    { id: "diets", label: "Diet guidance", icon: "◌" },
    { id: "attendance", label: "Attendance", icon: "◷" },
    { id: "attendance-qr", label: "Attendance QR & settings", icon: "▦" },
    { id: "payments", label: "Payments", icon: "▤" },
    { id: "offers", label: "Offers", icon: "✳" },
    { id: "equipment", label: "Equipment", icon: "◈" },
    { id: "admin-profile", label: "My profile", icon: "○" },
    { id: "gym-settings", label: "Gym settings", icon: "⚙" },
    { id: "tickets", label: "Support tickets", icon: "▣" },
  ],
  TRAINER: [
    { id: "overview", label: "Overview", icon: "⌂" },
    { id: "members", label: "Member Management", icon: "◎" },
    { id: "shift-management", label: "Assign Trainer", icon: "◷" },
    { id: "member-shift-management", label: "Member Shift Management", icon: "◷" },
    { id: "training", label: "Training plans", icon: "↗" },
    { id: "diets", label: "Diet guidance", icon: "◌" },
    { id: "trainer-attendance", label: "My Attendance", icon: "◷" },
    { id: "admin-profile", label: "My profile", icon: "○" },
    { id: "tickets", label: "Support tickets", icon: "▣" },
  ],
  USER: [
    { id: "overview", label: "Overview", icon: "⌂" },
    { id: "available-memberships", label: "Available memberships", icon: "▦" },
    { id: "my-subscription", label: "My subscription", icon: "▤" },
    { id: "training", label: "My training", icon: "↗" },
    { id: "smart-explorer", label: "Smart Muscle Explorer", icon: "◎" },
    { id: "diets", label: "Diet guidance", icon: "◌" },
    { id: "attendance", label: "My attendance", icon: "◷" },
    { id: "payments", label: "Payment history", icon: "▤" },
    { id: "offers", label: "Gym offers", icon: "✳" },
    { id: "equipment", label: "Equipment", icon: "◈" },
    { id: "profile", label: "My account", icon: "○" },
    { id: "tickets", label: "Support tickets", icon: "▣" },
  ],
} as const;

export type ManagedRole = keyof typeof ROLE_MENUS;
export const DISABLED_ROLE_MENUS_SETTING = "role_menu_disabled";

const validDisabledMenuKeys = new Set([
  ...Object.entries(ROLE_MENUS).flatMap(([role, items]) =>
    items.map((item) => `${role}:${item.id}`),
  ),
  "USER:fees",
]);

export function roleMenuKey(role: ManagedRole, menuId: string): string {
  return `${role}:${menuId}`;
}

export function isManagedRoleMenu(role: ManagedRole, menuId: string): boolean {
  return ROLE_MENUS[role].some((item) => item.id === menuId);
}

export function parseDisabledRoleMenus(value: string | null | undefined): string[] {
  if (value === null || value === undefined) return [];
  const parsed: unknown = JSON.parse(value);
  if (
    !Array.isArray(parsed) ||
    !parsed.every((key) => typeof key === "string" && validDisabledMenuKeys.has(key))
  ) {
    throw new Error("Stored role menu configuration is invalid.");
  }
  return [...new Set(parsed)];
}
