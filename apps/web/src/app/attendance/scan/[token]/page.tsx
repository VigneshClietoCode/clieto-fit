import AttendanceScan from "./attendance-scan";

export default async function AttendanceTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <AttendanceScan initialToken={token} />;
}
