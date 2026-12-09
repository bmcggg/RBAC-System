// Kiểm tra quyền phía giao diện (chỉ để ẩn/hiện, bảo mật thật nằm ở Backend)
const can = (me, perm) => !!me && me.permissions.includes(perm);
const sameId = (a, b) => String(a) === String(b);
const missingOf = (role, me) => role.permissions.filter((p) => !me.permissions.includes(p));

const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
