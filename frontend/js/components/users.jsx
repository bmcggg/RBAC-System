function UserTable({ users, me, offset, onEdit, onAssign, onToggleLock, onDelete }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>STT</th><th>Họ tên</th><th>Email</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr>
        </thead>
        <tbody>
          {users.length === 0 ? (
            <tr><td colSpan="6" style={{ textAlign: "center" }}>Không có dữ liệu</td></tr>
          ) : users.map((u, i) => {
            const isSelf = sameId(u.id, me.id);
            return (
              <tr key={u.id}>
                <td>{offset + i + 1}</td>
                <td>{u.fullName}{isSelf && " (bạn)"}</td>
                <td>{u.email}</td>
                <td>{u.roles.map((r) => <span key={r.id} className="badge">{r.name}</span>)}</td>
                <td><span className={`badge ${u.status}`}>{u.status === "locked" ? "Đã khóa" : "Hoạt động"}</span></td>
                <td>
                  {can(me, "users:update") && <button onClick={() => onEdit(u)}>Sửa</button>}
                  {can(me, "roles:assign") && can(me, "roles:read") && <button onClick={() => onAssign(u)}>Vai trò</button>}
                  {can(me, "users:update") && (
                    <button disabled={isSelf} onClick={() => onToggleLock(u)}>{u.status === "locked" ? "Mở khóa" : "Khóa"}</button>
                  )}
                  {can(me, "users:delete") && <button className="danger" disabled={isSelf} onClick={() => onDelete(u)}>Xóa</button>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}



function UserModal({ user, roles, me, notify, onClose, onSaved }) {
  const isNew = !user;
  const [form, setForm] = useState({
    email: user?.email || "", fullName: user?.fullName || "", phone: user?.phone || "", password: "", roleIds: [],
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const validate = () => {
    const e = {};
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = "Email không hợp lệ";
    if (form.fullName.trim().length < 2) e.fullName = "Họ tên phải có ít nhất 2 ký tự";
    if (form.phone.trim() && !/^\+[1-9]\d{7,14}$/.test(form.phone.trim())) e.phone = "Số điện thoại dạng +84912345678";
    if (isNew && !PASSWORD_RE.test(form.password)) e.password = "Tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    const clean = { email: form.email.trim().toLowerCase(), fullName: form.fullName.trim(), phone: form.phone.trim() || null };
    setSaving(true);
    try {
      if (isNew) {
        const payload = { ...clean, password: form.password };
        if (form.roleIds.length) payload.roleIds = form.roleIds;
        await api.post("/users", payload);
      } else {
        const changed = Object.fromEntries(Object.entries(clean).filter(([k, v]) => v !== (user[k] ?? null)));
        if (Object.keys(changed).length) await api.patch(`/users/${user.id}`, changed);
      }
      notify("success", isNew ? "Tạo người dùng thành công." : "Cập nhật người dùng thành công.");
      onSaved();
    } catch (err) {
      const fieldErrors = {};
      err.details.forEach((d) => { if (d.field) fieldErrors[d.field] = d.message; });
      if (err.code === "EMAIL_ALREADY_EXISTS") fieldErrors.email = err.message;
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) notify("error", err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleRole = (id) =>
    setForm({ ...form, roleIds: form.roleIds.includes(id) ? form.roleIds.filter((x) => x !== id) : [...form.roleIds, id] });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <h3>{isNew ? "Thêm người dùng" : "Sửa người dùng"}</h3>
        <Field label="Email *" error={errors.email}><input className={errors.email ? "invalid" : ""} value={form.email} onChange={set("email")} /></Field>
        <Field label="Họ tên *" error={errors.fullName}><input className={errors.fullName ? "invalid" : ""} value={form.fullName} onChange={set("fullName")} /></Field>
        <Field label="Số điện thoại" error={errors.phone}><input className={errors.phone ? "invalid" : ""} value={form.phone} onChange={set("phone")} placeholder="+84912345678" /></Field>
        {isNew && (
          <Field label="Mật khẩu *" error={errors.password}><input type="password" autoComplete="new-password" className={errors.password ? "invalid" : ""} value={form.password} onChange={set("password")} /></Field>
        )}
        {isNew && can(me, "roles:assign") && (
          <div>
            <label>Vai trò</label>
            {errors.roleIds && <div className="field-error">{errors.roleIds}</div>}
            {roles.map((r) => {
              const missing = missingOf(r, me);
              return (
                <label key={r.id} className="check">
                  <input type="checkbox" checked={form.roleIds.includes(r.id)} disabled={missing.length > 0} onChange={() => toggleRole(r.id)} />
                  <span>{r.name}{missing.length > 0 && <span className="muted"> — vượt quyền của bạn</span>}</span>
                </label>
              );
            })}
            <div className="muted" style={{ marginTop: 6 }}>Không chọn gì: người dùng mới nhận vai trò "Thành viên".</div>
          </div>
        )}
        <div className="modal-actions">
          <button className="primary" onClick={handleSubmit} disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</button>
          <button onClick={onClose}>Hủy</button>
        </div>
      </div>
    </div>
  );
}


function RoleAssignModal({ user, roles, me, notify, onClose, onSaved }) {
  const initial = user.roles.map((r) => String(r.id));
  const [selected, setSelected] = useState(initial);
  const [saving, setSaving] = useState(false);
  const isSelf = sameId(user.id, me.id);
  const toggle = (id) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  const handleSave = async () => {
    const toAdd = selected.filter((id) => !initial.includes(id));
    const toRemove = initial.filter((id) => !selected.includes(id));
    const ops = [
      ...toAdd.map((id) => ({ id, action: "gán", run: () => api.put(`/users/${user.id}/roles/${id}`) })),
      ...toRemove.map((id) => ({ id, action: "gỡ", run: () => api.delete(`/users/${user.id}/roles/${id}`) })),
    ];
    if (!ops.length) return onClose();
    setSaving(true);

    const results = await Promise.allSettled(ops.map((op) => op.run()));
    setSaving(false);
    const failed = results
      .map((r, i) => ({ r, op: ops[i] }))
      .filter(({ r }) => r.status === "rejected")
      .map(({ r, op }) => `Không thể ${op.action} "${roles.find((x) => sameId(x.id, op.id))?.name}": ${r.reason.message}`);
    if (failed.length) notify("error", failed.join(" "));
    else notify("success", `Đã cập nhật vai trò cho ${user.fullName}.`);
    onSaved();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <h3>Vai trò của {user.fullName}</h3>
        {roles.map((r) => {
          const id = String(r.id);
          const missing = missingOf(r, me);
          const lockedSelf = isSelf && initial.includes(id); // không tự gỡ vai trò của mình
          return (
            <label key={id} className="check">
              <input type="checkbox" checked={selected.includes(id)} disabled={missing.length > 0 || lockedSelf} onChange={() => toggle(id)} />
              <span>
                <b>{r.name}</b> <span className="muted">({r.code}, {r.permissions.length} quyền)</span>
                {missing.length > 0 && <span className="muted"> — vượt quyền của bạn</span>}
                {lockedSelf && <span className="muted"> — không thể tự gỡ</span>}
              </span>
            </label>
          );
        })}
        <div className="modal-actions">
          <button className="primary" onClick={handleSave} disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</button>
          <button onClick={onClose}>Hủy</button>
        </div>
      </div>
    </div>
  );
}
