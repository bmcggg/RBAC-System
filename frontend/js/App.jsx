function App() {
  const [me, setMe] = useState(null);
  const [checking, setChecking] = useState(!!getToken());
  const [tab, setTab] = useState("users");
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const notify = useCallback((type, text) => {
    setToast({ type, text });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const loadMe = useCallback(async () => {
    const { data } = await api.get("/me");
    setMe(data);
    return data;
  }, []);

  // F5 trang: còn token trong sessionStorage -> thử lấy lại /me
  useEffect(() => {
    if (!getToken()) return;
    (async () => {
      try { await loadMe(); } catch (e) { /* 401 đã được interceptor xử lý */ }
      finally { setChecking(false); }
    })();
  }, [loadMe]);

  useEffect(() => {
    const onExpired = () => {
      setMe(null);
      notify("error", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
    };
    window.addEventListener("auth:expired", onExpired);
    return () => window.removeEventListener("auth:expired", onExpired);
  }, [notify]);

  const logout = () => { setToken(null); setMe(null); setTab("users"); };

  if (checking) return <div className="container">Đang tải…</div>;

  const tabs = [
    can(me, "users:read") && { key: "users", label: "Người dùng" },
    can(me, "roles:read") && { key: "roles", label: "Vai trò" },
    me && { key: "me", label: "Hồ sơ của tôi" },
  ].filter(Boolean);
  const current = tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key;

  return (
    <div className="container">
      {!me ? (
        <LoginPage onLoggedIn={loadMe} />
      ) : (
        <>
          <div className="header">
            <div>
              <h1>Quản lý Người dùng &amp; Phân quyền</h1>
              <div className="muted">
                {me.fullName} ({me.email}) · {me.roles.map((r) => <span key={r.id} className="badge">{r.name}</span>)}
              </div>
            </div>
            <button onClick={logout}>Đăng xuất</button>
          </div>
          <div className="tabs">
            {tabs.map((t) => (
              <button key={t.key} className={current === t.key ? "active" : ""} onClick={() => setTab(t.key)}>{t.label}</button>
            ))}
          </div>
          {current === "users" && <UsersPage me={me} notify={notify} reloadMe={loadMe} />}
          {current === "roles" && <RolesPage me={me} notify={notify} reloadMe={loadMe} />}
          {current === "me" && <MyProfile me={me} />}
        </>
      )}
      {toast && <div className={`toast ${toast.type}`}>{toast.text}</div>}
    </div>
  );
}


ReactDOM.createRoot(document.getElementById("root")).render(<App />);
