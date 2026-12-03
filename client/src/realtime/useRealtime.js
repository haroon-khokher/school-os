import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import { SERVER_ORIGIN } from "../api/client";

const EVENTS = ["ledger:changed", "attendance:changed", "students:changed", "results:changed"];

/**
 * Keeps every screen live. The server announces "something changed" (ids only, no data);
 * we then refetch through the normal role-checked API.
 */
export function useRealtime(enabled) {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled) return undefined;
    const socket = io(SERVER_ORIGIN, { withCredentials: true, transports: ["websocket", "polling"] });
    let timer;
    const refresh = () => {
      clearTimeout(timer); // bursts (e.g. a whole class marked) collapse into one refetch
      timer = setTimeout(() => queryClient.invalidateQueries(), 400);
    };
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    EVENTS.forEach((event) => socket.on(event, refresh));
    return () => { clearTimeout(timer); socket.disconnect(); };
  }, [enabled, queryClient]);

  return connected;
}
