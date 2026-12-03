import { useQuery } from "@tanstack/react-query";
import { fetchList } from "./client";

const STATIC = { staleTime: 5 * 60 * 1000 };

export const useClasses = () => useQuery({ queryKey: ["classes"], queryFn: () => fetchList("/classes"), ...STATIC });
export const useSections = () => useQuery({ queryKey: ["sections"], queryFn: () => fetchList("/sections"), ...STATIC });
