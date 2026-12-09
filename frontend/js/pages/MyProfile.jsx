function MyProfile({ me }) {
  return (
    <div>
      <table>
        <tbody>
          <tr><th>Họ tên</th><td>{me.fullName}</td></tr>
          <tr><th>Email</th><td>{me.email}</td></tr>
          <tr><th>Số điện thoại</th><td>{me.phone || "—"}</td></tr>
          <tr><th>Vai trò</th><td>{me.roles.map((r) => <span key={r.id} className="badge">{r.name}</span>)}</td></tr>
          <tr>
            <th>Quyền hiệu lực</th>
            <td>{me.permissions.length === 0 ? <span className="muted">(trống)</span> : me.permissions.map((p) => <span key={p} className="badge">{p}</span>)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
