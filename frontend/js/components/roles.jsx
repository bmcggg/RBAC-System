function RoleModal({ role, catalog, me, notify, onClose, onSaved }) {
  const isNew = !role;
  const [form, setForm] = useState({ code: "", name: role?.name || "", description: role?.description || "" });
  const [perms, setPerms] = useState(role?.permissions || []);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const items = catalog.length ? catalog
    : [...new Set([...(role?.permissions || []), ...me.permissions])].sort().map((c) => ({ code: c, resource: c.split(":")[0] }));
  const groups = items.reduce((acc, p) => ({ ...acc, [p.resource]: [...(acc[p.resource] || []), p] }), {});

  const validate = () => {
    const e = {};
    if (isNew && !/^[a-z][a-z0-9-]{2,49}$/.test(form.code)) e.code = "Chữ thường, số, gạch nối; 3–50 ký tự; bắt đầu bằng chữ";
    if (form.name.trim().length < 2) e.name = "Tên vai trò phải có ít nhất 2 ký tự";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const togglePerm = (code) => setPerms(perms.includes(code) ? perms.filter((p) => p !== code) : [...perms, code]);

  const handleSubmit = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      if (isNew) {
        await api.post("/roles", { code: form.code, name: form.name.trim(), description: form.description.trim() || null, permissions: perms });
      } else {
        const body = {};
        if (form.name.trim() !== role.name) body.name = form.name.trim();
        if ((form.description.trim() || null) !== (role.description ?? null)) body.description = form.description.trim() || null;
        if (Object.keys(body).length) await api.patch(`/roles/${role.id}`, body);
        const changed = perms.length !== role.permissions.length || perms.some((p) => !role.permissions.includes(p));
        if (!role.isSystem && changed) await api.put(`/roles/${role.id}/permissions`, { permissions: perms });
      }
      notify("success", isNew ? "Tạo vai trò thành công." : "Cập nhật vai trò thành công.");
      onSaved();
    } catch (err) {
      const fieldErrors = {};
      err.details.forEach((d) => { if (d.field && d.field !== "permissions") fieldErrors[d.field] = d.message; });
      if (err.code === "ROLE_CODE_EXISTS") fieldErrors.code = err.message;
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length || err.code === "PERMISSION_NOT_FOUND") notify("error", err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <h3>{isNew ? "Thêm vai trò" : `Sửa vai trò: ${role.code}`}</h3>
        {isNew && <Field label="Mã vai trò *" error={errors.code}><input className={errors.code ? "invalid" : ""} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="vd: tro-giang" /></Field>}
        <Field label="Tên *" error={errors.name}><input className={errors.name ? "invalid" : ""} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Mô tả" error={errors.description}><textarea rows="2" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <label>Quyền {role?.isSystem && <span className="muted">(vai trò hệ thống: không đổi được)</span>}</label>
        {Object.entries(groups).map(([resource, list]) => (
          <div key={resource}>
            <div className="group-title">{resource}</div>
            {list.map((p) => {
              const lacking = !me.permissions.includes(p.code);
              return (
                <label key={p.code} className="check">
                  <input type="checkbox" checked={perms.includes(p.code)} disabled={!!role?.isSystem || lacking} onChange={() => togglePerm(p.code)} />
                  <span>{p.code}{p.description && <span className="muted"> — {p.description}</span>}{lacking && <span className="muted"> (bạn không có quyền này)</span>}</span>
                </label>
              );
            })}
          </div>
        ))}
        <div className="modal-actions">
          <button className="primary" onClick={handleSubmit} disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</button>
          <button onClick={onClose}>Hủy</button>
        </div>
      </div>
    </div>
  );
}
