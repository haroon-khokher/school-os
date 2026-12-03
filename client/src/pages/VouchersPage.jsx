import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, fetchList, openPdf } from "../api/client";
import { useClasses } from "../api/hooks";
import { useAuth } from "../auth/useAuth";
import { classLabel, monthLabel, recentMonths, rs, shortDate, thisMonth } from "../lib/format";
import { Badge, Button, Card, EmptyState, Field, Input, Notice, PageHeader, Pagination, QueryBoundary, Select, StatusBadge, Table } from "../ui";
import PaymentModal from "./PaymentModal";

function GenerateCard() {
  const queryClient = useQueryClient();
  const classes = useClasses().data?.data || [];
  const [form, setForm] = useState({ month: thisMonth(), dueDate: "", classId: "" });
  const generate = useMutation({
    mutationFn: () => api.post("/vouchers/generate", { month: form.month, dueDate: form.dueDate || undefined, classId: form.classId || undefined }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const result = generate.data;

  return (
    <Card title="Issue monthly vouchers" className="mb-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Month"><Input type="month" value={form.month} onChange={set("month")} /></Field>
        <Field label="Due date" hint="Blank = the 10th"><Input type="date" value={form.dueDate} onChange={set("dueDate")} /></Field>
        <Field label="Class"><Select value={form.classId} onChange={set("classId")}><option value="">Whole school</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select></Field>
        <div className="flex items-end gap-2">
          <Button onClick={() => generate.mutate()} loading={generate.isPending} disabled={!form.month}>Generate</Button>
          <Button tone="secondary" onClick={() => openPdf(`/vouchers/pdf?month=${form.month}${form.classId ? `&classId=${form.classId}` : ""}`)}>All PDFs</Button>
        </div>
      </div>
      {generate.isError && <div className="mt-4"><Notice tone="red">{errorMessage(generate.error)}</Notice></div>}
      {result && (
        <div className="mt-4"><Notice tone="green">
          {monthLabel(result.month)}: {result.created} new vouchers issued, {result.alreadyIssued} already existed (nobody is billed twice).
          {result.withoutFeeStructure > 0 && ` ${result.withoutFeeStructure} students have no fee structure.`}
        </Notice></div>
      )}
    </Card>
  );
}

export default function VouchersPage() {
  const { user } = useAuth();
  const isAdmin = user.role === "admin";
  const canPay = user.role === "parent";
  const [filters, setFilters] = useState({ month: "", status: "", overdue: "", search: "" });
  const [page, setPage] = useState(1);
  const [paying, setPaying] = useState(null);
  const update = (key) => (e) => { setFilters((f) => ({ ...f, [key]: e.target.value })); setPage(1); };

  const query = useQuery({
    queryKey: ["vouchers", filters, page],
    queryFn: () => fetchList("/vouchers", { page, limit: 25, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader title="Fee vouchers" subtitle={isAdmin ? "Monthly vouchers, late fees and live status" : "Fee vouchers and what is still due"} />
      {isAdmin && <GenerateCard />}
      <Card>
        <div className="mb-4 flex flex-wrap gap-3">
          <Select className="max-w-[11rem]" value={filters.month} onChange={update("month")}><option value="">All months</option>{recentMonths(24).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</Select>
          <Select className="max-w-[10rem]" value={filters.status} onChange={update("status")}><option value="">Any status</option><option value="unpaid">Unpaid</option><option value="partial">Partial</option><option value="paid">Paid</option></Select>
          <Select className="max-w-[10rem]" value={filters.overdue} onChange={update("overdue")}><option value="">Due or not</option><option value="true">Overdue only</option></Select>
          {isAdmin && <Input className="max-w-xs" placeholder="Search student or GR number" value={filters.search} onChange={update("search")} />}
        </div>
        <QueryBoundary query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No vouchers found" hint={isAdmin ? "Issue this month's vouchers above." : undefined} />}>
          {(result) => (
            <>
              <Table rows={result.data} columns={[
                { header: "Voucher", cell: (v) => <><b>{v.voucherNo}</b><span className="block text-xs text-slate-500">{monthLabel(v.month)} - due {shortDate(v.dueDate)}</span></> },
                { header: "Student", cell: (v) => <>{v.studentId?.name}<span className="block text-xs text-slate-500">{v.studentId?.grNumber} - {classLabel(v.studentId)}</span></> },
                { header: "Payable", align: "right", cell: (v) => <>{rs(v.payable)}{v.lateFee > 0 && <span className="block text-xs text-rose-500">incl. {rs(v.lateFee)} late fee</span>}{v.discount > 0 && <span className="block text-xs text-emerald-600">-{rs(v.discount)} discount</span>}</> },
                { header: "Paid", align: "right", cell: (v) => rs(v.paid) },
                { header: "Remaining", align: "right", cell: (v) => <b className={v.remaining ? "text-rose-600" : "text-emerald-600"}>{rs(v.remaining)}</b> },
                { header: "Status", cell: (v) => <span className="flex flex-wrap gap-1"><StatusBadge status={v.status} />{v.isOverdue && <Badge tone="red">overdue</Badge>}</span> },
                { header: "", align: "right", cell: (v) => (
                  <div className="flex justify-end gap-2">
                    <Button tone="secondary" onClick={() => openPdf(`/vouchers/${v._id}/pdf`)}>PDF</Button>
                    {(isAdmin || canPay) && v.remaining > 0 && <Button onClick={() => setPaying(v)}>{isAdmin ? "Collect" : "Pay"}</Button>}
                  </div>) },
              ]} />
              <Pagination pagination={result.pagination} onPage={setPage} />
            </>
          )}
        </QueryBoundary>
      </Card>
      {paying && <PaymentModal voucher={paying} role={user.role} onClose={() => setPaying(null)} />}
    </>
  );
}
