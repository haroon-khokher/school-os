import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, fetchList } from "../api/client";
import { classLabel, monthLabel, rs, shortDate } from "../lib/format";
import { Badge, Button, Card, EmptyState, Notice, PageHeader, Pagination, QueryBoundary, StatusBadge, Table } from "../ui";

export default function DefaultersPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const defaulters = useQuery({ queryKey: ["defaulters", page], queryFn: () => fetchList("/vouchers/defaulters", { page, limit: 25 }), placeholderData: keepPreviousData });
  const messages = useQuery({ queryKey: ["messages"], queryFn: () => fetchList("/messages", { limit: 10 }) });

  const remind = useMutation({
    mutationFn: (studentIds) => api.post("/vouchers/defaulters/remind", studentIds ? { studentIds } : {}).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["messages"] }),
  });
  const result = remind.data;

  return (
    <>
      <PageHeader
        title="Defaulters"
        subtitle="Students with overdue fees. This list updates the moment a payment is recorded."
        actions={<Button onClick={() => remind.mutate()} loading={remind.isPending}>Send WhatsApp reminders to all</Button>}
      />
      {remind.isError && <div className="mb-4"><Notice tone="red">{errorMessage(remind.error)}</Notice></div>}
      {result && (
        <div className="mb-4"><Notice tone={result.failed ? "amber" : "green"}>
          {result.attempted} reminders processed: {result.sent} sent, {result.disabled} logged only (WhatsApp not configured), {result.failed} failed. Every message is recorded below.
        </Notice></div>
      )}

      <Card title={defaulters.data ? `Total outstanding: ${rs(defaulters.data.totalOutstanding)}` : "Defaulters"}>
        <QueryBoundary query={defaulters} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No defaulters" hint="Every overdue voucher is paid." />}>
          {(result2) => (
            <>
              <Table rows={result2.data} rowKey={(r) => r.studentId} columns={[
                { header: "Student", cell: (r) => <><b>{r.student?.name}</b><span className="block text-xs text-slate-500">{r.student?.grNumber} - {classLabel(r.student)}</span></> },
                { header: "Guardian", cell: (r) => <>{r.student?.guardianName}<span className="block text-xs text-slate-500">{r.student?.guardianPhone}</span></> },
                { header: "Overdue since", cell: (r) => shortDate(r.oldestDueDate) },
                { header: "Months", cell: (r) => <span className="flex flex-wrap gap-1">{r.vouchers.slice(0, 4).map((v) => <Badge key={v._id} tone={v.status === "partial" ? "amber" : "red"}>{monthLabel(v.month)}</Badge>)}{r.vouchers.length > 4 && <Badge>+{r.vouchers.length - 4}</Badge>}</span> },
                { header: "Outstanding", align: "right", cell: (r) => <b className="text-rose-600">{rs(r.outstanding)}</b> },
                { header: "", align: "right", cell: (r) => <Button tone="secondary" onClick={() => remind.mutate([r.studentId])}>Remind</Button> },
              ]} />
              <Pagination pagination={result2.pagination} onPage={setPage} />
            </>
          )}
        </QueryBoundary>
      </Card>

      <Card title="WhatsApp message log" className="mt-6">
        <QueryBoundary query={messages} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No messages sent yet" />}>
          {(d) => (
            <Table rows={d.data} columns={[
              { header: "When", cell: (m) => shortDate(m.createdAt) }, { header: "Student", cell: (m) => m.studentId?.name || "-" },
              { header: "Type", cell: (m) => m.kind }, { header: "To", cell: (m) => m.to },
              { header: "Status", cell: (m) => <StatusBadge status={m.status} /> }, { header: "Message", cell: (m) => <span className="text-xs text-slate-500">{m.error || m.body}</span> },
            ]} />
          )}
        </QueryBoundary>
      </Card>
    </>
  );
}
