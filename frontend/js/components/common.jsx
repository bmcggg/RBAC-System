function SearchBar({ onSearch }) {
  const [input, setInput] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => onSearch(input), 400); // debounce 400ms
    return () => clearTimeout(timer);
  }, [input]);
  return <input placeholder="Tìm theo họ tên, email (tối thiểu 2 ký tự)…" value={input} onChange={(e) => setInput(e.target.value)} />;
}


function Pagination({ meta, limit, onPageChange, onLimitChange }) {
  return (
    <div className="pagination">
      <span>Hiển thị:</span>
      <select value={limit} onChange={(e) => onLimitChange(Number(e.target.value))}>
        {[5, 10, 20].map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <span>dòng/trang · Tổng {meta.totalItems}</span>
      <button disabled={meta.page <= 1} onClick={() => onPageChange(meta.page - 1)}>Prev</button>
      <span>Trang {meta.page}/{meta.totalPages}</span>
      <button disabled={meta.page >= meta.totalPages} onClick={() => onPageChange(meta.page + 1)}>Next</button>
    </div>
  );
}

function Field({ label, error, children }) {
  return (
    <div>
      <label>{label}</label>
      {children}
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}
