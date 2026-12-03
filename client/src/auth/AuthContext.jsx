import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { AuthContext } from "./useAuth";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api.get("/auth/me")
      .then(({ data }) => active && setUser(data.user))
      .catch(() => active && setUser(null))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    async login(identifier, password, rememberMe = true) {
      const { data } = await api.post("/auth/login", { identifier, password, rememberMe });
      setUser(data.user);
      return data.user;
    },
    async logout() {
      try { await api.post("/auth/logout"); } finally { setUser(null); }
    },
  }), [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
