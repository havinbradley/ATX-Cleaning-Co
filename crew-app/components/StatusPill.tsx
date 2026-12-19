const MAP: Record<string, [string, string]> = {
  requested: ['Waiting on crew', 'gray'],
  suggested: ['New times suggested', 'amber'],
  scheduled: ['Scheduled', ''],
  in_progress: ['In progress', 'amber'],
  completed: ['Completed', 'green'],
  cancelled: ['Cancelled', 'red'],
};
export default function StatusPill({ status }: { status: string }) {
  const [label, cls] = MAP[status] || [status, 'gray'];
  return <span className={`pill ${cls}`}>{label}</span>;
}
