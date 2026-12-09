function LoginPage({ onLoggedIn }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.email.trim() || !form.password) return setError("Vui lòng nhập email và mật khẩu.");
    setLoading(true);
    setError("");
    try {
      const { data } = await api.post("/auth/tokens", { grantType: "password", email: form.email.trim(), password: form.password });
      setToken(data.accessToken);
      await onLoggedIn();
    } catch (err) {
      setToken(null);
      setError(err.message); 
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="login" onSubmit={handleSubmit} noValidate>
      <h1>Đăng nhập</h1>
      <label>Email</label>
      <input name="email" type="email" autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      <label>Mật khẩu</label>
      <input name="password" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
      {error && <p className="error">{error}</p>}
      <div className="modal-actions">
        <button className="primary" type="submit" disabled={loading}>{loading ? "Đang đăng nhập…" : "Đăng nhập"}</button>
      </div>
    </form>
  );
}
