function UsersPage({ me, notify, reloadMe }) {
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 5, totalItems: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(5);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [roleId, setRoleId] = useState("");
  const [roles, setRoles] = useState([]);
  const [editing, setEditing] = useState(undefined); 
  const [assigning, setAssigning] = useState(null);

  const handleError = useCallback((err) => {
    notify("error", err.message);
    if (err.status === 403) reloadMe().catch(() => {});
  }, [notify, reloadMe]);

  const fetchUsers = useCallback(async () => {
    const params = { page, limit, sort: "-createdAt" };
    if (search.trim().length >= 2) params.q = search.trim();
    if (status) params.status = status;
    if (roleId) params.roleId = roleId;
    try {
      const { data } = await api.get("/users", { params });
      setUsers(data.data);
      setMeta(data.meta);
      if (page > data.meta.totalPages) setPage(data.meta.totalPages); 
    } catch (err) {
      handleError(err);
    }
  }, [page, limit, search, status, roleId, handleError]);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  useEffect(() => {
    if (!can(me, "roles:read")) return;
    (async () => {
      try {
        const { data } = await api.get("/roles", { params: { limit: 100 } });
        setRoles(data.data);
      } catch (err) { handleError(err); }
    })();
  }, [me, handleError]);

  const changeFilter = (setter) => (value) => { setter(value); setPage(1); };

  const toggleLock = async (user) => {
    const next = user.status === "locked" ? "active" : "locked";
    try {
      await api.patch(`/users/${user.id}`, { status: next });
      notify("success", next === "locked" ? `Đã khóa "${user.fullName}".` : `Đã mở khóa "${user.fullName}".`);
    } catch (err) { handleError(err); }
    fetchUsers();
  };

  const deleteUser = async (user) => {
    if (!window.confirm(`Bạn có chắc muốn xóa "${user.fullName}"?`)) return;
    try {
      await api.delete(`/users/${user.id}`);
      notify("success", `Đã xóa "${user.fullName}".`);
    } catch (err) { handleError(err); }
    fetchUsers();
  };

  return (
    <div>
      <div className="toolbar">
        <SearchBar onSearch={changeFilter(setSearch)} />
        <select value={status} onChange={(e) => changeFilter(setStatus)(e.target.value)}>
          <option value="">Tất cả trạng thái</option>
          <option value="active">Hoạt động</option>
          <option value="locked">Đã khóa</option>
        </select>
        {can(me, "roles:read") && (
          <select value={roleId} onChange={(e) => changeFilter(setRoleId)(e.target.value)}>
            <option value="">Tất cả vai trò</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        {can(me, "users:create") && <button className="primary" onClick={() => setEditing(null)}>+ Thêm người dùng</button>}
      </div>
      <UserTable users={users} me={me} offset={(meta.page - 1) * meta.limit}
        onEdit={setEditing} onAssign={setAssigning} onToggleLock={toggleLock} onDelete={deleteUser} />
      <Pagination meta={meta} limit={limit} onPageChange={setPage} onLimitChange={changeFilter(setLimit)} />
      {editing !== undefined && (
        <UserModal user={editing} roles={roles} me={me} notify={notify}
          onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); fetchUsers(); }} />
      )}
      {assigning && (
        <RoleAssignModal user={assigning} roles={roles} me={me} notify={notify}
          onClose={() => setAssigning(null)} onSaved={() => { setAssigning(null); fetchUsers(); reloadMe().catch(() => {}); }} />
      )}
    </div>
  );
}
