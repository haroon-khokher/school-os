import axios from "axios";

const configured = String(
  import.meta.env.PROD ? "/api" : (import.meta.env.VITE_API_URL || "http://localhost:5000/api")
).trim().replace(/\/$/, "");

export const API_URL = configured;
export const SERVER_ORIGIN = configured === "/api" ? (typeof window !== "undefined" ? window.location.origin : "") : configured.replace(/\/api$/, "");

export const api = axios.create({ baseURL: configured, withCredentials: true, timeout: 20000 });

/** Human readable message from any failed request. */
export function errorMessage(error, fallback = "Something went wrong") {
  if (!error.response) return "Cannot reach the server. Check that the backend is running.";
  const { message, details } = error.response.data?.error || {};
  const first = details && typeof details === "object" ? Object.values(details).flat()[0] : null;
  const detail = first && typeof first === "object" ? `${first.field ? `${first.field}: ` : ""}${first.message}` : null;
  return detail ? `${message} - ${detail}` : message || fallback;
}

/** Open a server-generated PDF (voucher, receipt, report card) in a new tab. The login cookie travels with it. */
export const openPdf = (path) => window.open(`${configured}${path}`, "_blank", "noopener");

/** Download a file through the API (e.g. the import template). */
export function downloadUrl(path) {
  return `${configured}${path}`;
}

export const fetchList = (path, params) => api.get(path, { params }).then((r) => r.data);
