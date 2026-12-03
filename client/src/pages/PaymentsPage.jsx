import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchList, openPdf } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { monthLabel, rs, shortDate } from "../lib/format";
import { Badge, Button, Card, EmptyState, Input, Notice, PageHeader, Pagination, QueryBoundary, Table } from "../ui";
import PaymentModal from "./PaymentModal";

function CollectCard() {
  const [search, setSearch] = useState("");
  const [paying, setPaying] = useState(null);
  const query = useQuery({
    queryKey: ["collect-search", search],
    queryFn: () => fetchList("/vouchers", { search, limit: 12, status: undefined }),
    enabled: search.trim().length >= 2,
  });
  const open = (query.data?.data || []).filter((v) => v.remaining > 0);

  return (
    <Card title="Collect a payment" className="mb-6">
      <Input placeholder="Search student name or GR number..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-md" />
      {search.trim().length >= 2 && (
        <div className="mt-4">
          {query.isPending ? <p className="text-sm text-slate-500">Searching...</p> : open.length === 0 ? <EmptyState title="Nothing due" hint="No unpaid vouchers match that search." /> : (
            <Table rows={open} columns={[
              { header: "Student", cell: (v) => <><b>{v.studentId?.name}</b><span className="block text-xs text-slate-500">{v.studentId?.grNumber}</span></> },
              { header: "Voucher", cell: (v) => <>{v.voucherNo}<span className="block text-xs text-slate-500">{monthLabel(v.month)}</span></> },
              { header: "Remaining", align: "right", cell: (v) => <b className="text-rose-600">{rs(v.remaining)}</b> },
              { header: "", align: "right", cell: (v) => <Button onClick={() => setPaying(v)}>Collect</Button> },
            ]} />
          )}
        </div>
      )}
      {paying && <PaymentModal voucher={paying} role="admin" onClose={() => setPaying(null)} />}
    </Card>
  );
}

export default function PaymentsPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ["payments", page], queryFn: () => fetchList("/payments", { page, limit: 25 }), placeholderData: keepPreviousData });

  return (
    <>
      <PageHeader title="Payments" subtitle={user.role === "admin" ? "Cash, bank and JazzCash/Easypaisa payments with receipts" : "Your payment history"} />
      {user.role === "admin" ? <CollectCard /> : <div className="mb-6"><Notice>To pay a fee online, open <b>Vouchers</b> and press <b>Pay</b> next to the voucher.</Notice></div>}
      <Card title="Payment history">
        <QueryBoundary query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No payments yet" />}>
          {(result) => (
            <>
              <Table rows={result.data} columns={[
                { header: "Receipt", cell: (p) => <button type="button" onClick={() => openPdf(`/payments/${p._id}/receipt`)} className="font-semibold text-blue-600 hover:underline">{p.receiptNo}</button> },
                { header: "Student", cell: (p) => `${p.studentId?.name} (${p.studentId?.grNumber})` },
                { header: "Voucher", cell: (p) => p.voucherId?.voucherNo },
                { header: "Method", cell: (p) => <Badge tone="blue">{p.method}</Badge> },
                { header: "Date", cell: (p) => shortDate(p.paidAt) },
                { header: "Amount", align: "right", cell: (p) => <b>{rs(p.amount)}</b> },
              ]} />
              <Pagination pagination={result.pagination} onPage={setPage} />
            </>
          )}
        </QueryBoundary>
      </Card>
    </>
  );
}
