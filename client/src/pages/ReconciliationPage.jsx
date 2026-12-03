import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, fetchList } from "../api/client";
import { rs, shortDate } from "../lib/format";
import { Badge, Button, Card, EmptyState, Input, Notice, PageHeader, Pagination, QueryBoundary, Select, StatusBadge, Table } from "../ui";

function UploadCard() {
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const upload = useMutation({
    mutationFn: () => { const body = new FormData(); body.append("file", file); return api.post("/bank/upload", body).then((r) => r.data); },
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const r = upload.data;

  return (
    <Card title="Upload bank statement" className="mb-6">
      <p className="mb-4 text-sm text-slate-500">CSV with a reference column, a narration column and an amount column. Rows that quote a voucher number (e.g. VCH-202611-GR1001) become payments. Uploading the same statement twice records nothing twice.</p>
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" accept=".csv,.xlsx" onChange={(e) => { setFile(e.target.files[0]); upload.reset(); }} className="text-sm" />
        <Button onClick={() => upload.mutate()} disabled={!file} loading={upload.isPending}>Match payments</Button>
      </div>
      {upload.isError && <div className="mt-4"><Notice tone="red">{errorMessage(upload.error)}</Notice></div>}
      {r && <div className="mt-4"><Notice tone={r.unmatched + r.review ? "amber" : "green"}>{r.totalRows} rows: {r.matched} matched and posted, {r.review} need review, {r.unmatched} unmatched, {r.duplicates} already uploaded before.</Notice></div>}
    </Card>
  );
}

function MatchCell({ row }) {
  const queryClient = useQueryClient();
  const [voucherNo, setVoucherNo] = useState("");
  const match = useMutation({
    mutationFn: () => api.patch(`/bank/rows/${row._id}/match`, { voucherNo: voucherNo.trim() }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  if (row.status === "matched") return <span className="text-xs text-slate-500">{row.voucherNo}</span>;
  return (
    <div>
      <div className="flex gap-2"><Input className="!py-1.5 !text-xs" placeholder="VCH-202611-GR1001" value={voucherNo} onChange={(e) => setVoucherNo(e.target.value)} /><Button tone="secondary" disabled={voucherNo.length < 5} loading={match.isPending} onClick={() => match.mutate()}>Match</Button></div>
      {match.isError && <p className="mt-1 text-xs text-rose-600">{errorMessage(match.error)}</p>}
      {match.data?.data?.status === "review" && <p className="mt-1 text-xs text-amber-600">{match.data.data.reason}</p>}
    </div>
  );
}

export default function ReconciliationPage() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ["bank-rows", status, page], queryFn: () => fetchList("/bank/rows", { status: status || undefined, page, limit: 25 }), placeholderData: keepPreviousData });
  const counts = query.data?.counts || {};

  return (
    <>
      <PageHeader title="Bank reconciliation" subtitle="Match the bank's statement to vouchers and review what could not be matched" />
      <UploadCard />
      <Card title="Statement rows" action={
        <Select className="max-w-[12rem]" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All rows</option><option value="unmatched">Unmatched ({counts.unmatched || 0})</option><option value="review">Needs review ({counts.review || 0})</option><option value="matched">Matched ({counts.matched || 0})</option>
        </Select>}>
        <QueryBoundary query={query} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No rows" hint="Upload a bank statement to begin." />}>
          {(result) => (
            <>
              <Table rows={result.data} columns={[
                { header: "Date", cell: (r) => shortDate(r.date) }, { header: "Bank ref", cell: (r) => <b>{r.bankRef}</b> },
                { header: "Narration", cell: (r) => <span className="text-xs">{r.narration}</span> },
                { header: "Amount", align: "right", cell: (r) => rs(r.amount) },
                { header: "Status", cell: (r) => <><StatusBadge status={r.status} />{r.reason && <span className="mt-1 block text-xs text-slate-500">{r.reason}</span>}</> },
                { header: "Voucher", cell: (r) => <MatchCell row={r} /> },
              ]} />
              <Pagination pagination={result.pagination} onPage={setPage} />
            </>
          )}
        </QueryBoundary>
      </Card>
      <div className="mt-4 flex gap-2 text-sm text-slate-500"><Badge tone="green">matched = payment posted</Badge><Badge tone="amber">review = voucher found but amount refused</Badge><Badge tone="red">unmatched = no voucher number</Badge></div>
    </>
  );
}
