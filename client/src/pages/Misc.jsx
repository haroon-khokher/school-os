import { Link } from "react-router-dom";

const Message = ({ title, text }) => (
  <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
    <h1 className="text-2xl font-bold text-slate-800">{title}</h1>
    <p className="mt-2 text-slate-500">{text}</p>
    <Link to="/dashboard" className="mt-5 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white">Back to dashboard</Link>
  </div>
);

export const NotFound = () => <Message title="Page not found" text="That page does not exist." />;
export const Unauthorized = () => <Message title="Not allowed" text="Your account does not have access to that page." />;
