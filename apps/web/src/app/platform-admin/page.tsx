import type { Metadata } from "next";
import DashboardClient from "../dashboard/dashboard-client";

export const metadata: Metadata = {
  title: "Platform Management Console | Clieto Fit",
};

export default function PlatformAdminPage() {
  return <DashboardClient platformAdminRoute />;
}
