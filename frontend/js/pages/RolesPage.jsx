function RolesPage({ me, notify, reloadMe }) {
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [editing, setEditing] = useState(undefined);

  const handleError = useCallback((err) => {
    notify("error", err.message);
    if (err.status === 403) reloadMe().catch(() => {});
  }, [notify, reloadMe]);

  const load = useCallback(async () => {
    try {

      const [rolesRes, permRes] = await Promise.all([
        api.get("/roles", { params: { limit: 100 } }),
        can(me, "permissions:read") ? api.get("/permissions") : Promise.resolve({ data: { data: [] } }),
      ]);
      setRoles(rolesRes.data.data);
      setCatalog(permRes.data.data);
    } catch (err) { handleError(err); }
  }, [me, handleError]);

  useEffect(() => { load(); }, [load]);

  const deleteRole = async (role) => {
    if (!window.confirm(`Xóa vai trò "${role.name}"?`)) return;
    try {
      await api.delete(`/roles/${role.id}`);
      notify("success", `Đã xóa vai trò "${role.name}".`);
    } catch (err) { handleError(err); } 
    load();
  };

  return (
    <div>
      <div className="toolbar">
        {can(me, "roles:create") && <button className="primary" onClick={() => setEditing(null)}>+ Thêm vai trò</button>}
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Mã</th><th>Tên</th><th>Quyền</th><th>Người dùng</th><th>Loại</th><th>Thao tác</th></tr></thead>
          <tbody>
            {roles.length === 0 ? (
              <tr><td colSpan="6" style={{ textAlign: "center" }}>Không có dữ liệu</td></tr>
            ) : roles.map((r) => (
              <tr key={r.id}>
                <td>{r.code}</td>
                <td><b>{r.name}</b>{r.description && <div className="muted">{r.description}</div>}</td>
                <td>{r.permissions.length === 0 ? <span className="muted">(không có)</span> : r.permissions.map((p) => <span key={p} className="badge">{p}</span>)}</td>
                <td>{r.userCount}</td>
                <td>{r.isSystem ? <span className="badge system">Hệ thống</span> : <span className="badge">Tùy chỉnh</span>}</td>
                <td>
                  {can(me, "roles:update") && <button onClick={() => setEditing(r)}>Sửa</button>}
                  {can(me, "roles:delete") && !r.isSystem && <button className="danger" onClick={() => deleteRole(r)}>Xóa</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing !== undefined && (
        <RoleModal role={editing} catalog={catalog} me={me} notify={notify}
          onClose={() => setEditing(undefined)}
          onSaved={() => { setEditing(undefined); load(); reloadMe().catch(() => {}); }} />
      )}
    </div>
  );
}
