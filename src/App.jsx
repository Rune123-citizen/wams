// ═══════════════════════════════════════════════════════════════
//  WAMS ENTERPRISE — Web Based Automated Manufacturing System
//  Single shared state via useReducer — all dashboards read from
//  the same state object, all mutations go through one reducer.
// ═══════════════════════════════════════════════════════════════
import { useReducer, useState, useRef, useEffect } from "react";

// ── INITIAL SHARED STATE ─────────────────────────────────────────
const INIT = {
  // master data
  users: [
    { id: "ADM-001", username: "admin", password: "123", role: "Admin", name: "Administrator" },
    { id: "DLR-001", username: "dealer", password: "123", role: "Dealer", name: "Apex Industrial Corp" },
    { id: "EMP-SC1", username: "sales", password: "123", role: "Sales Coordinator", name: "Rajesh Kumar" },
    { id: "EMP-PM1", username: "production", password: "123", role: "Production Manager", name: "Priya Sharma" },
    { id: "EMP-IM1", username: "inventory", password: "123", role: "Inventory Manager", name: "Anil Singh" },
    { id: "SUP-001", username: "supplier1", password: "123", role: "Supplier", name: "SteelWorks Global" },
  ],

  products: [
    { id: "PRD-001", name: "Hydraulic Valve Assembly", salePrice: 4200, stock: 8 },
    { id: "PRD-002", name: "Precision Gear Module", salePrice: 1850, stock: 25 },
    { id: "PRD-003", name: "Servo Motor Unit", salePrice: 6750, stock: 5 },
  ],
  rawMaterials: [
    { id: "RM-001", name: "Hardened Steel Rods", stock: 12, reorderLimit: 20, unit: "kg" },
    { id: "RM-002", name: "Hydraulic Seals Kit", stock: 4, reorderLimit: 15, unit: "units" },
    { id: "RM-003", name: "Aluminum Alloy Billets", stock: 30, reorderLimit: 25, unit: "kg" },
    { id: "RM-004", name: "Copper Winding Wire", stock: 8, reorderLimit: 20, unit: "m" },
  ],
  // Bill of Materials: how much raw material per 1 finished unit
  bom: {
    "PRD-001": [{ rmId: "RM-001", qtyPer: 5 }, { rmId: "RM-002", qtyPer: 3 }],
    "PRD-002": [{ rmId: "RM-001", qtyPer: 2 }, { rmId: "RM-003", qtyPer: 4 }],
    "PRD-003": [{ rmId: "RM-003", qtyPer: 3 }, { rmId: "RM-004", qtyPer: 6 }],
  },
  dealers: [
    { id: "DLR-001", name: "Apex Industrial Corp", region: "North", creditLimit: 500000, usedCredit: 120000 },
    { id: "DLR-002", name: "TechFlow Distributors", region: "South", creditLimit: 300000, usedCredit: 80000 },
  ],
  suppliers: [
    { id: "SUP-001", name: "SteelWorks Global", contact: "+91-9812345678", rating: 4, address: "Chennai, TN" },
    { id: "SUP-002", name: "PneumaticParts Ltd", contact: "+91-9823456789", rating: 5, address: "Pune, MH" },
  ],
  // transactional data — starts empty
  salesOrders: [],   // { id, dealerId, dealerName, prodId, prodName, qty, value, status, date }
  purchaseOrders: [],   // { id, rmId, rmName, qty, supplierId, supplierName, status, date }
  productionOrders: [],   // { id, soId, prodId, prodName, qty, status, startDate }
  quotations: [],   // { id, poId, rmName, supplierId, supplierName, price, validDate }
  invoices: [],   // { id, soId, dealerName, amount, date, paymentStatus }
  notifications: [],   // { id, msg, time, read, type }
};

// ── PURE REDUCER ─────────────────────────────────────────────────
// Every mutation is here. No stale closures — reducer receives
// full current state so every read is fresh.
function reducer(state, action) {
  switch (action.type) {

    // ── Dealer places order
    // ── AUTHENTICATION MUTATIONS ──
    case "ADD_USER": {
      return {
        ...state,
        users: [...state.users, action.user],
        notifications: [notif(`👤 New user '${action.user.username}' registered successfully.`, "success"), ...state.notifications],
      };
    }

    case "UPDATE_PASSWORD": {
      return {
        ...state,
        users: state.users.map(u => u.username === action.username ? { ...u, password: action.newPassword } : u),
        notifications: [notif(`🔑 Password updated for user '${action.username}'.`, "success"), ...state.notifications],
      };
    }

    case "PLACE_ORDER": {
      const { soId, dealerId, dealerName, prodId, prodName, qty, value } = action;
      return {
        ...state,
        salesOrders: [...state.salesOrders, {
          id: soId, dealerId, dealerName, prodId, prodName, qty, value,
          status: "Pending", date: ts(),
        }],
        dealers: state.dealers.map(d =>
          d.id === dealerId ? { ...d, usedCredit: d.usedCredit + value } : d
        ),
        notifications: [notif(`🛒 New Sales Order ${soId} placed by ${dealerName} — ${qty}× ${prodName}`, "info"), ...state.notifications],
      };
    }

    // ── Sales coordinator forwards SO to production
    case "FORWARD_TO_PRODUCTION": {
      const so = state.salesOrders.find(s => s.id === action.soId);
      return {
        ...state,
        salesOrders: state.salesOrders.map(s =>
          s.id === action.soId ? { ...s, status: "Forwarded" } : s
        ),
        notifications: [notif(`📋 SO ${action.soId} forwarded to Production for ${so?.qty}× ${so?.prodName}`, "info"), ...state.notifications],
      };
    }

    // ── Production BOM check FAILS → alert inventory
    case "BOM_FAIL": {
      const { soId, prodName, fails } = action;
      const alertMsg = `⚠ BOM FAILED for ${prodName}: ${fails.map(f => `${f.rmName} needs ${f.needed}, has ${f.have}`).join(" | ")} — Inventory alerted`;
      return {
        ...state,
        notifications: [notif(alertMsg, "danger"), ...state.notifications],
      };
    }

    // ── Inventory generates a Purchase Order → stock goes up immediately (simulates receipt)
    case "GENERATE_PO": {
      const { poId, rmId, rmName, qty, supplierId, supplierName } = action;
      return {
        ...state,
        purchaseOrders: [...state.purchaseOrders, {
          id: poId, rmId, rmName, qty, supplierId, supplierName,
          status: "Pending", date: ts(),
        }],
        rawMaterials: state.rawMaterials.map(r =>
          r.id === rmId ? { ...r, stock: r.stock + qty } : r
        ),
        notifications: [notif(`📦 PO ${poId} generated for ${rmName} (+${qty} units restocked). RFQ sent to ${supplierName}.`, "success"), ...state.notifications],
      };
    }

    // ── Supplier submits quotation
    case "SUBMIT_QUOTATION": {
      const { qId, poId, rmName, supplierId, supplierName, price } = action;
      return {
        ...state,
        quotations: [...state.quotations, {
          id: qId, poId, rmName, supplierId, supplierName,
          price, validDate: ts(),
        }],
        notifications: [notif(`💰 Quotation ${qId} received from ${supplierName} — ${rmName} @ ₹${price}/unit`, "info"), ...state.notifications],
      };
    }

    // ── Production BOM check PASSES → start production, deduct RM, add finished goods, generate invoice
    case "BOM_PASS": {
      const { soId } = action;
      const so = state.salesOrders.find(s => s.id === soId);
      if (!so) return state;

      const bomItems = state.bom[so.prodId] || [];
      const mfgId = gid("MFG");
      const invId = gid("INV");

      // deduct raw materials
      let newRM = state.rawMaterials.map(r => {
        const item = bomItems.find(b => b.rmId === r.id);
        if (!item) return r;
        return { ...r, stock: Math.max(0, r.stock - item.qtyPer * so.qty) };
      });

      return {
        ...state,
        salesOrders: state.salesOrders.map(s =>
          s.id === soId ? { ...s, status: "Completed" } : s
        ),
        rawMaterials: newRM,
        products: state.products.map(p =>
          p.id === so.prodId ? { ...p, stock: p.stock + so.qty } : p
        ),
        productionOrders: [...state.productionOrders, {
          id: mfgId, soId, prodId: so.prodId, prodName: so.prodName,
          qty: so.qty, status: "Completed", startDate: ts(),
        }],
        invoices: [...state.invoices, {
          id: invId, soId, dealerName: so.dealerName,
          amount: so.value, date: ts(), paymentStatus: "Unpaid",
        }],
        notifications: [
          notif(`✅ Production STARTED for ${so.prodName} (${so.qty} units). RM deducted. Invoice ${invId} auto-generated.`, "success"),
          ...state.notifications,
        ],
      };
    }

    // ── Mark invoice paid
    case "MARK_PAID":
      return {
        ...state,
        invoices: state.invoices.map(i =>
          i.id === action.invId ? { ...i, paymentStatus: "Paid" } : i
        ),
        notifications: [notif(`💳 Invoice ${action.invId} marked as Paid.`, "success"), ...state.notifications],
      };

    // ── Clear / read notifications
    case "CLEAR_NOTIFS":
      return { ...state, notifications: state.notifications.map(n => ({ ...n, read: true })) };

    default: return state;
  }
}

// ── HELPERS ──────────────────────────────────────────────────────
let _seq = 0;
const gid = p => `${p}-${(++_seq).toString().padStart(4, "0")}`;
const ts = () => new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const notif = (msg, type = "info") => ({ id: gid("N"), msg, time: ts(), read: false, type });
const INR = n => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });

// ── DESIGN TOKENS (inline-style-first to avoid Tailwind purge issues) ──────────
const C = {
  bg0: "#020817",   // page bg
  bg1: "#0f172a",   // card bg
  bg2: "#1e293b",   // input / row bg
  border: "#334155",
  text: "#e2e8f0",
  muted: "#64748b",
  blue: "#60a5fa",
  indigo: "#818cf8",
  green: "#34d399",
  amber: "#fbbf24",
  red: "#f87171",
  purple: "#c084fc",
  orange: "#fb923c",
};

const statusStyle = s => {
  const m = {
    "Pending": { bg: "rgba(120,53,15,.35)", color: "#fbbf24", border: "rgba(120,53,15,.6)" },
    "Forwarded": { bg: "rgba(30,58,138,.35)", color: "#93c5fd", border: "rgba(30,58,138,.6)" },
    "In Production": { bg: "rgba(76,29,149,.35)", color: "#c4b5fd", border: "rgba(76,29,149,.6)" },
    "Completed": { bg: "rgba(5,46,22,.35)", color: "#6ee7b7", border: "rgba(5,46,22,.8)" },
    "Credit Hold": { bg: "rgba(127,29,29,.35)", color: "#fca5a5", border: "rgba(127,29,29,.6)" },
    "Approved": { bg: "rgba(5,46,22,.35)", color: "#6ee7b7", border: "rgba(5,46,22,.8)" },
    "Unpaid": { bg: "rgba(127,29,29,.35)", color: "#fca5a5", border: "rgba(127,29,29,.6)" },
    "Paid": { bg: "rgba(5,46,22,.35)", color: "#6ee7b7", border: "rgba(5,46,22,.8)" },
    "Submitted": { bg: "rgba(30,58,138,.35)", color: "#93c5fd", border: "rgba(30,58,138,.6)" },
    "BOM Failed": { bg: "rgba(127,29,29,.35)", color: "#fca5a5", border: "rgba(127,29,29,.6)" },
    "BOM Passed": { bg: "rgba(5,46,22,.35)", color: "#6ee7b7", border: "rgba(5,46,22,.8)" },
  };
  const t = m[s] || { bg: "rgba(51,65,85,.35)", color: "#94a3b8", border: "rgba(51,65,85,.6)" };
  return {
    padding: "2px 10px", borderRadius: 99, fontSize: 11, fontFamily: "monospace",
    background: t.bg, color: t.color, border: `1px solid ${t.border}`, whiteSpace: "nowrap"
  };
};

// ── UI ATOMS ─────────────────────────────────────────────────────
const Badge = ({ s }) => <span style={statusStyle(s)}>{s}</span>;

const Card = ({ children, style = {}, glow = false }) => (
  <div style={{
    background: "rgba(15,23,42,0.75)", backdropFilter: "blur(12px)",
    border: `1px solid ${C.border}`, borderRadius: 16,
    boxShadow: glow ? "0 0 28px rgba(96,165,250,.10)" : "none",
    ...style,
  }}>{children}</div>
);

const Stat = ({ label, val, color = C.blue }) => (
  <Card style={{ padding: "14px 18px" }}>
    <div style={{ fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 4 }}>{label}</div>
    <div style={{ fontSize: 20, fontWeight: 700, color, fontFamily: "monospace" }}>{val}</div>
  </Card>
);

const Btn = ({ children, onClick, color = "#2563eb", disabled = false, style = {} }) => (
  <button onClick={onClick} disabled={disabled} style={{
    padding: "9px 18px", borderRadius: 10, border: "none", cursor: disabled ? "not-allowed" : "pointer",
    background: disabled ? C.bg2 : color, color: disabled ? C.muted : "white",
    fontWeight: 700, fontSize: 13, transition: "filter .15s",
    ...style,
  }}
    onMouseEnter={e => { if (!disabled) e.target.style.filter = "brightness(1.15)"; }}
    onMouseLeave={e => { e.target.style.filter = "brightness(1)"; }}
  >{children}</button>
);

const Input = ({ value, onChange, type = "text", placeholder = "", style = {} }) => (
  <input type={type} value={value} onChange={onChange} placeholder={placeholder} style={{
    width: "100%", background: C.bg2, border: `1px solid ${C.border}`, borderRadius: 10,
    padding: "10px 12px", color: C.text, fontSize: 13, fontFamily: type === "number" ? "monospace" : "inherit",
    outline: "none", boxSizing: "border-box", ...style,
  }} />
);

const Select = ({ value, onChange, children }) => (
  <select value={value} onChange={onChange} style={{
    width: "100%", background: C.bg2, border: `1px solid ${C.border}`, borderRadius: 10,
    padding: "10px 12px", color: C.text, fontSize: 13, outline: "none",
  }}>{children}</select>
);

// ── NOTIFICATION BELL ─────────────────────────────────────────────
function NotifBell({ notifs, onClear }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    const h = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const unread = notifs.filter(n => !n.read).length;
  const typeColor = t => ({ danger: C.red, success: C.green, info: C.blue }[t] || C.muted);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button onClick={() => setOpen(o => !o)} style={{
        position: "relative", padding: "8px 10px", borderRadius: 12,
        background: C.bg2, border: `1px solid ${C.border}`, cursor: "pointer", display: "flex", alignItems: "center",
      }}>
        <svg width="17" height="17" fill="none" stroke={C.muted} strokeWidth="2" viewBox="0 0 24 24">
          <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 00-4.946-5.904V4a2 2 0 10-4 0v1.096A6 6 0 005 11v3.159c0 .538-.214 1.055-.595 1.436L3 17h5m7 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {unread > 0 && (
          <span style={{
            position: "absolute", top: -5, right: -5, minWidth: 17, height: 17, borderRadius: 99,
            background: "#ef4444", color: "white", fontSize: 10, fontWeight: 700,
            display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px",
            animation: "wamsPulse 2s infinite",
          }}>{unread}</span>
        )}
      </button>
      {open && (
        <div style={{
          position: "absolute", right: 0, top: 46, width: 340,
          background: "#0f172a", border: `1px solid ${C.border}`, borderRadius: 16,
          zIndex: 200, overflow: "hidden", boxShadow: "0 24px 60px rgba(0,0,0,.6)",
        }}>
          <div style={{
            display: "flex", justifyContent: "space-between", alignItems: "center",
            padding: "12px 16px", borderBottom: `1px solid ${C.bg2}`
          }}>
            <span style={{ color: C.text, fontSize: 13, fontWeight: 700 }}>
              System Alerts {unread > 0 && <span style={{ color: C.red, fontFamily: "monospace" }}>({unread} new)</span>}
            </span>
            <button onClick={() => { onClear(); setOpen(false); }}
              style={{ color: C.blue, fontSize: 12, background: "none", border: "none", cursor: "pointer" }}>
              Mark all read
            </button>
          </div>
          <div style={{ maxHeight: 280, overflowY: "auto" }}>
            {notifs.length === 0
              ? <div style={{ padding: 20, color: C.muted, fontSize: 13, textAlign: "center" }}>No alerts</div>
              : notifs.map(n => (
                <div key={n.id} style={{
                  padding: "10px 16px", borderBottom: `1px solid rgba(51,65,85,.3)`,
                  background: n.read ? "transparent" : "rgba(30,58,138,.12)",
                  borderLeft: `3px solid ${n.read ? "transparent" : typeColor(n.type)}`,
                }}>
                  <div style={{ color: C.text, fontSize: 12, marginBottom: 3 }}>{n.msg}</div>
                  <div style={{ color: C.muted, fontSize: 11 }}>{n.time}</div>
                </div>
              ))
            }
          </div>
        </div>
      )}
    </div>
  );
}

// ── TOP NAV ──────────────────────────────────────────────────────
function TopNav({ role, onLogout, notifs, onClear }) {
  const roleColor = {
    "Dealer": "#06b6d4", "Sales Coordinator": "#6366f1", "Production Manager": "#a855f7",
    "Inventory Manager": "#14b8a6", "Supplier": "#f97316", "Admin": "#ec4899",
  }[role] || C.blue;
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "11px 28px", background: "rgba(2,8,23,.92)", backdropFilter: "blur(20px)",
      borderBottom: `1px solid rgba(51,65,85,.4)`, position: "sticky", top: 0, zIndex: 100,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{
          width: 34, height: 34, borderRadius: 10,
          background: "linear-gradient(135deg,#3b82f6,#6366f1)",
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: "0 0 18px rgba(99,102,241,.4)",
        }}>
          <span style={{ color: "white", fontWeight: 900, fontSize: 16 }}>W</span>
        </div>
        <div>
          <span style={{ color: "#f1f5f9", fontWeight: 800, fontSize: 16 }}>WAMS</span>
          <span style={{ color: C.muted, fontSize: 15 }}> Enterprise</span>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{
          padding: "4px 14px", borderRadius: 99, fontSize: 12, fontFamily: "monospace",
          background: `${roleColor}18`, border: `1px solid ${roleColor}40`, color: roleColor,
        }}>{role}</span>
        <NotifBell notifs={notifs} onClear={onClear} />
        <Btn onClick={onLogout} color="#1e293b" style={{ border: `1px solid ${C.border}`, color: C.muted, fontSize: 12, padding: "7px 14px" }}>
          ↩ Logout
        </Btn>
      </div>
    </div>
  );
}

// ── SECTION HEADER ───────────────────────────────────────────────
const SectionHead = ({ title, sub }) => (
  <div style={{ marginBottom: 24 }}>
    <h2 style={{ color: C.text, fontSize: 23, fontWeight: 900, margin: "0 0 4px", letterSpacing: "-0.02em" }}>{title}</h2>
    {sub && <p style={{ color: C.muted, fontSize: 13, margin: 0 }}>{sub}</p>}
  </div>
);

// ════════════════════════════════════════════════════════════════
//  1. LOGIN PAGE
// ════════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════════
//  1. AUTHENTICATION PAGE (Login / Register / Update Password)
// ════════════════════════════════════════════════════════════════
function LoginPage({ onLogin, state, dispatch }) {
  const [mode, setMode] = useState("login"); // "login" | "register" | "update"
  const [form, setForm] = useState({ username: "", password: "", newPassword: "", role: "Dealer", name: "" });
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const handleAuth = (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (mode === "login") {
      const user = state.users.find(u => u.username === form.username && u.password === form.password);
      if (user) {
        onLogin(user); // Grants access to the dashboard!
      } else {
        setError("Invalid username or password.");
      }
    }

    else if (mode === "register") {
      if (state.users.some(u => u.username === form.username)) {
        return setError("Username already exists.");
      }
      const newUser = { id: gid("USR"), username: form.username, password: form.password, role: form.role, name: form.name || form.username };
      dispatch({ type: "ADD_USER", user: newUser });
      setSuccess("Account created! You can now log in.");
      setMode("login");
      setForm({ ...form, password: "" });
    }

    else if (mode === "update") {
      const user = state.users.find(u => u.username === form.username && u.password === form.password);
      if (!user) {
        return setError("Invalid username or current password.");
      }
      dispatch({ type: "UPDATE_PASSWORD", username: form.username, newPassword: form.newPassword });
      setSuccess("Password updated successfully! Please log in.");
      setMode("login");
      setForm({ ...form, password: "", newPassword: "" });
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: C.bg0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, position: "relative" }}>
      <div style={{ position: "relative", width: "100%", maxWidth: 420, zIndex: 2 }}>

        {/* Logo Header */}
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <div style={{ width: 68, height: 68, borderRadius: 20, margin: "0 auto 16px", background: "linear-gradient(135deg,#3b82f6,#6366f1)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 50px rgba(99,102,241,.35)" }}>
            <span style={{ color: "white", fontSize: 30, fontWeight: 900 }}>W</span>
          </div>
          <h1 style={{ fontSize: 32, fontWeight: 900, color: "white", margin: "0 0 8px", letterSpacing: "-0.03em" }}>WAMS <span style={{ background: "linear-gradient(90deg,#60a5fa,#818cf8)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>Edge</span></h1>
          <p style={{ color: C.muted, fontSize: 14, margin: 0 }}>Secure Enterprise Access</p>
        </div>

        {/* Auth Card */}
        <Card style={{ padding: 28 }} glow>
          <div style={{ display: "flex", gap: 10, marginBottom: 20, borderBottom: `1px solid ${C.bg2}`, paddingBottom: 15 }}>
            <button onClick={() => { setMode("login"); setError(null); setSuccess(null); }} style={{ flex: 1, background: "none", border: "none", color: mode === "login" ? C.blue : C.muted, fontWeight: 700, cursor: "pointer", fontSize: 14 }}>Login</button>
            <button onClick={() => { setMode("register"); setError(null); setSuccess(null); }} style={{ flex: 1, background: "none", border: "none", color: mode === "register" ? C.blue : C.muted, fontWeight: 700, cursor: "pointer", fontSize: 14 }}>Register</button>
            <button onClick={() => { setMode("update"); setError(null); setSuccess(null); }} style={{ flex: 1, background: "none", border: "none", color: mode === "update" ? C.blue : C.muted, fontWeight: 700, cursor: "pointer", fontSize: 14 }}>Update Pass</button>
          </div>

          {error && <div style={{ background: "rgba(239,68,68,0.15)", color: "#fca5a5", padding: "10px", borderRadius: 8, fontSize: 13, marginBottom: 16, border: "1px solid rgba(239,68,68,0.3)" }}>⚠ {error}</div>}
          {success && <div style={{ background: "rgba(52,211,153,0.15)", color: "#86efac", padding: "10px", borderRadius: 8, fontSize: 13, marginBottom: 16, border: "1px solid rgba(52,211,153,0.3)" }}>✅ {success}</div>}

          <form onSubmit={handleAuth} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label style={{ fontSize: 12, color: C.muted, marginBottom: 4, display: "block" }}>Username</label>
              <Input value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} placeholder="Enter username" required />
            </div>

            {mode === "register" && (
              <>
                <div>
                  <label style={{ fontSize: 12, color: C.muted, marginBottom: 4, display: "block" }}>Full Name / Company Name</label>
                  <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Apex Industrial" required />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: C.muted, marginBottom: 4, display: "block" }}>Role</label>
                  <Select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
                    <option value="Dealer">Dealer</option>
                    <option value="Sales Coordinator">Sales Coordinator</option>
                    <option value="Production Manager">Production Manager</option>
                    <option value="Inventory Manager">Inventory Manager</option>
                    <option value="Supplier">Supplier</option>
                    <option value="Admin">Admin</option>
                  </Select>
                </div>
              </>
            )}

            <div>
              <label style={{ fontSize: 12, color: C.muted, marginBottom: 4, display: "block" }}>
                {mode === "update" ? "Current Password" : "Password"}
              </label>
              <Input type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="••••••••" required />
            </div>

            {mode === "update" && (
              <div>
                <label style={{ fontSize: 12, color: C.muted, marginBottom: 4, display: "block" }}>New Password</label>
                <Input type="password" value={form.newPassword} onChange={e => setForm({ ...form, newPassword: e.target.value })} placeholder="••••••••" required />
              </div>
            )}

            <Btn type="submit" color="linear-gradient(135deg,#3b82f6,#6366f1)" style={{ marginTop: 10, padding: "12px" }}>
              {mode === "login" ? "Authenticate" : mode === "register" ? "Create Account" : "Change Password"}
            </Btn>
          </form>
        </Card>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
//  2. DEALER DASHBOARD  (Step 1)
// ════════════════════════════════════════════════════════════════
function DealerDashboard({ state, dispatch }) {
  const dealer = state.dealers.find(d => d.id === "DLR-001");
  const [prodId, setProdId] = useState("PRD-001");
  const [qty, setQty] = useState(20);
  const [result, setResult] = useState(null);   // { ok, msg, soId }

  const product = state.products.find(p => p.id === prodId);
  const orderValue = (product?.salePrice || 0) * qty;
  const available = dealer ? dealer.creditLimit - dealer.usedCredit : 0;
  const stockOk = product ? product.stock >= qty : false;
  const myOrders = state.salesOrders.filter(s => s.dealerId === dealer?.id);

  const placeOrder = () => {
    if (!dealer || !product) return;
    if (dealer.usedCredit + orderValue > dealer.creditLimit) {
      setResult({ ok: false, msg: `Credit Hold — order value ${INR(orderValue)} exceeds available credit ${INR(available)}.` });
      return;
    }
    const soId = gid("SO");
    dispatch({
      type: "PLACE_ORDER", soId, dealerId: dealer.id, dealerName: dealer.name,
      prodId, prodName: product.name, qty, value: orderValue
    });
    setResult({ ok: true, msg: `Sales Order created successfully.`, soId });
  };

  return (
    <div style={{ padding: "28px 28px 40px", maxWidth: 940, margin: "0 auto" }}>
      <SectionHead title="Dealer Command Center"
        sub={`${dealer?.name} · Region: ${dealer?.region} · Step 1 of the Golden Path`} />

      {/* stats */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 24 }}>
        <Stat label="Credit Limit" val={INR(dealer?.creditLimit)} color={C.blue} />
        <Stat label="Used Credit" val={INR(dealer?.usedCredit)} color={C.amber} />
        <Stat label="Available" val={INR(available)} color={available > 0 ? C.green : C.red} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        {/* order form */}
        <Card style={{ padding: 24 }} glow>
          <div style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 18 }}>
            Place New Order
          </div>

          <div style={{ marginBottom: 14 }}>
            <div style={{ color: C.muted, fontSize: 11, marginBottom: 5 }}>Select Product</div>
            <Select value={prodId} onChange={e => { setProdId(e.target.value); setResult(null); }}>
              {state.products.map(p => <option key={p.id} value={p.id}>{p.name} (Stock: {p.stock})</option>)}
            </Select>
          </div>

          <div style={{ marginBottom: 16 }}>
            <div style={{ color: C.muted, fontSize: 11, marginBottom: 5 }}>Quantity Required</div>
            <Input type="number" value={qty}
              onChange={e => { setQty(Math.max(1, Number(e.target.value))); setResult(null); }} />
          </div>

          {/* order summary */}
          <div style={{
            background: C.bg0, borderRadius: 10, padding: "12px 14px", marginBottom: 16,
            border: `1px solid rgba(51,65,85,.4)`
          }}>
            {[
              ["Unit Price", INR(product?.salePrice), C.text],
              ["Order Value", INR(orderValue), C.blue],
              ["Warehouse Stock", `${product?.stock ?? 0} units`, stockOk ? C.green : C.red],
              ["Stock Status", stockOk ? "Sufficient" : `Shortfall: ${qty - (product?.stock || 0)} units`,
                stockOk ? C.green : C.red],
            ].map(([k, v, c]) => (
              <div key={k} style={{
                display: "flex", justifyContent: "space-between",
                fontSize: 12, padding: "4px 0", borderBottom: `1px solid rgba(51,65,85,.25)`
              }}>
                <span style={{ color: C.muted }}>{k}</span>
                <span style={{ color: c, fontFamily: "monospace", fontWeight: 600 }}>{v}</span>
              </div>
            ))}
          </div>

          {!stockOk && (
            <div style={{
              background: "rgba(127,29,29,.2)", border: "1px solid rgba(239,68,68,.3)",
              borderRadius: 10, padding: "8px 12px", marginBottom: 12, fontSize: 12, color: "#fca5a5"
            }}>
              ⚠ Stock is below requested quantity. Order will still be accepted — Sales Coordinator will handle the shortfall.
            </div>
          )}

          <Btn onClick={placeOrder} color="linear-gradient(135deg,#2563eb,#4f46e5)"
            style={{
              width: "100%", padding: "13px", borderRadius: 11, fontSize: 14,
              boxShadow: "0 4px 20px rgba(37,99,235,.3)"
            }}>
            Submit Order Request
          </Btn>

          {result && (
            <div style={{
              marginTop: 14, padding: "12px 14px", borderRadius: 10,
              background: result.ok ? "rgba(5,46,22,.4)" : "rgba(127,29,29,.4)",
              border: `1px solid ${result.ok ? "rgba(52,211,153,.3)" : "rgba(239,68,68,.3)"}`
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
                <span style={{ fontSize: 16 }}>{result.ok ? "✅" : "🚫"}</span>
                <Badge s={result.ok ? "Approved" : "Credit Hold"} />
              </div>
              <div style={{ color: result.ok ? "#86efac" : "#fca5a5", fontSize: 13 }}>{result.msg}</div>
              {result.soId && (
                <div style={{ color: C.blue, fontFamily: "monospace", fontSize: 12, marginTop: 5 }}>
                  Order ID: {result.soId}
                </div>
              )}
              {result.ok && (
                <div style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>
                  → Next: Login as Sales Coordinator (Step 2) to process this order
                </div>
              )}
            </div>
          )}
        </Card>

        {/* order history */}
        <Card style={{ padding: 24 }}>
          <div style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 18 }}>
            My Orders ({myOrders.length})
          </div>
          <div style={{ maxHeight: 360, overflowY: "auto" }}>
            {myOrders.length === 0
              ? <div style={{ color: "#334155", fontSize: 13, textAlign: "center", padding: "48px 0" }}>
                No orders placed yet
              </div>
              : myOrders.map(so => (
                <div key={so.id} style={{
                  padding: "12px 14px", background: C.bg2, borderRadius: 11,
                  marginBottom: 8, border: `1px solid rgba(51,65,85,.4)`
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <div style={{ color: C.blue, fontFamily: "monospace", fontSize: 12, marginBottom: 3 }}>{so.id}</div>
                      <div style={{ color: C.text, fontSize: 13, fontWeight: 600 }}>{so.prodName}</div>
                      <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>{so.qty} units · {INR(so.value)}</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <Badge s={so.status} />
                      <div style={{ color: C.muted, fontSize: 10, marginTop: 4 }}>{so.date}</div>
                    </div>
                  </div>
                </div>
              ))
            }
          </div>
        </Card>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
//  3. SALES COORDINATOR DASHBOARD  (Step 2)
// ════════════════════════════════════════════════════════════════
function SalesDashboard({ state, dispatch }) {
  const pendingOrders = state.salesOrders.filter(s => s.status === "Pending");
  const forwardedOrders = state.salesOrders.filter(s => s.status !== "Pending");

  const forward = soId => {
    dispatch({ type: "FORWARD_TO_PRODUCTION", soId });
  };

  return (
    <div style={{ padding: "28px 28px 40px", maxWidth: 940, margin: "0 auto" }}>
      <SectionHead title="Sales Pipeline"
        sub="Step 2 — Review dealer orders, verify stock and forward to Production" />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12, marginBottom: 24 }}>
        <Stat label="Total Orders" val={state.salesOrders.length} />
        <Stat label="Awaiting Review" val={pendingOrders.length} color={pendingOrders.length > 0 ? C.amber : C.green} />
        <Stat label="Forwarded" val={forwardedOrders.filter(s => s.status === "Forwarded").length} color={C.blue} />
        <Stat label="Completed" val={state.salesOrders.filter(s => s.status === "Completed").length} color={C.green} />
      </div>

      {state.salesOrders.length === 0 && (
        <Card style={{ padding: "48px 24px", textAlign: "center" }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>📭</div>
          <div style={{ color: C.muted, fontSize: 14 }}>No orders yet — Dealer must place an order first (Step 1)</div>
        </Card>
      )}

      {/* pending orders — need action */}
      {pendingOrders.length > 0 && (
        <>
          <div style={{
            color: C.amber, fontSize: 12, fontWeight: 700, textTransform: "uppercase",
            letterSpacing: "0.08em", marginBottom: 10
          }}>
            ⚡ Awaiting Your Action ({pendingOrders.length})
          </div>
          {pendingOrders.map(so => {
            const product = state.products.find(p => p.id === so.prodId);
            const shortfall = so.qty - (product?.stock || 0);
            const hasShort = shortfall > 0;
            return (
              <Card key={so.id} style={{
                padding: 20, marginBottom: 12,
                border: hasShort ? "1px solid rgba(239,68,68,.35)" : `1px solid ${C.border}`
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
                      <span style={{ color: C.blue, fontFamily: "monospace", fontSize: 13 }}>{so.id}</span>
                      <Badge s={so.status} />
                      {hasShort && (
                        <span style={{
                          padding: "2px 9px", borderRadius: 99, fontSize: 10,
                          background: "rgba(127,29,29,.3)", color: "#fca5a5", border: "1px solid rgba(239,68,68,.35)",
                          animation: "wamsPulse 2s infinite"
                        }}>
                          ⚠ STOCK DEFICIT
                        </span>
                      )}
                    </div>
                    <div style={{ color: C.text, fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{so.prodName}</div>
                    <div style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>{so.dealerName} · {so.date}</div>

                    {/* stock analysis row */}
                    <div style={{
                      display: "flex", gap: 20, fontSize: 12,
                      background: C.bg0, borderRadius: 9, padding: "8px 14px", width: "fit-content"
                    }}>
                      <span>Requested: <b style={{ color: C.text, fontFamily: "monospace" }}>{so.qty}</b></span>
                      <span>In Warehouse: <b style={{ color: hasShort ? C.red : C.green, fontFamily: "monospace" }}>{product?.stock ?? 0}</b></span>
                      {hasShort && <span style={{ color: C.red }}>Shortfall: <b style={{ fontFamily: "monospace" }}>{shortfall} units</b></span>}
                      <span>Value: <b style={{ color: C.blue, fontFamily: "monospace" }}>{INR(so.value)}</b></span>
                    </div>

                    {hasShort && (
                      <div style={{ marginTop: 10, fontSize: 12, color: "#93c5fd" }}>
                        💡 Stock is insufficient — forwarding to Production will trigger a BOM check and procurement chain.
                      </div>
                    )}
                  </div>
                  <Btn onClick={() => forward(so.id)} color="#2563eb" style={{ marginLeft: 20 }}>
                    Forward to Production →
                  </Btn>
                </div>
              </Card>
            );
          })}
        </>
      )}

      {/* already forwarded / completed */}
      {forwardedOrders.length > 0 && (
        <>
          <div style={{
            color: C.muted, fontSize: 12, fontWeight: 700, textTransform: "uppercase",
            letterSpacing: "0.08em", margin: "24px 0 10px"
          }}>
            Pipeline History
          </div>
          {forwardedOrders.map(so => (
            <Card key={so.id} style={{ padding: "14px 18px", marginBottom: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ color: C.blue, fontFamily: "monospace", fontSize: 13 }}>{so.id}</span>
                  <span style={{ color: C.muted, fontSize: 12, marginLeft: 12 }}>{so.dealerName} · {so.prodName} × {so.qty}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ color: C.muted, fontFamily: "monospace", fontSize: 12 }}>{INR(so.value)}</span>
                  <Badge s={so.status} />
                </div>
              </div>
            </Card>
          ))}
        </>
      )}

      {/* invoices */}
      {state.invoices.length > 0 && (
        <>
          <div style={{
            color: C.green, fontSize: 12, fontWeight: 700, textTransform: "uppercase",
            letterSpacing: "0.08em", margin: "24px 0 10px"
          }}>
            Invoices Generated ({state.invoices.length})
          </div>
          {state.invoices.map(inv => (
            <Card key={inv.id} style={{ padding: "14px 18px", marginBottom: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ color: C.green, fontFamily: "monospace", fontSize: 13 }}>{inv.id}</span>
                  <span style={{ color: C.muted, fontSize: 12, marginLeft: 12 }}>{inv.dealerName} · {inv.date}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ color: C.text, fontFamily: "monospace", fontSize: 13 }}>{INR(inv.amount)}</span>
                  <Badge s={inv.paymentStatus} />
                </div>
              </div>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
//  4. PRODUCTION MANAGER DASHBOARD  (Steps 3 & 6)
// ════════════════════════════════════════════════════════════════
function ProductionDashboard({ state, dispatch }) {
  // bomResults is local UI state for showing pass/fail feedback
  // It's keyed by SO id and reset when state changes bring fresh RM stock
  const [bomResults, setBomResults] = useState({});

  const queue = state.salesOrders.filter(s => ["Forwarded", "In Production"].includes(s.status));
  const done = state.salesOrders.filter(s => s.status === "Completed");

  const runBom = (so) => {
    const bomItems = state.bom[so.prodId] || [];
    const fails = [];
    // IMPORTANT: read fresh state.rawMaterials here (not stale closure)
    bomItems.forEach(item => {
      const rm = state.rawMaterials.find(r => r.id === item.rmId);
      const needed = item.qtyPer * so.qty;
      if (!rm || rm.stock < needed) {
        fails.push({ rmName: rm?.name || item.rmId, needed, have: rm?.stock ?? 0 });
      }
    });

    if (fails.length > 0) {
      setBomResults(p => ({ ...p, [so.id]: { pass: false, fails } }));
      dispatch({ type: "BOM_FAIL", soId: so.id, prodName: so.prodName, fails });
    } else {
      setBomResults(p => ({ ...p, [so.id]: { pass: true } }));
      dispatch({ type: "BOM_PASS", soId: so.id });
    }
  };

  return (
    <div style={{ padding: "28px 28px 40px", maxWidth: 940, margin: "0 auto" }}>
      <SectionHead title="Factory Floor"
        sub="Steps 3 & 6 — Run BOM check; first time it fails (raw materials short), second time it passes" />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 24 }}>
        <Stat label="In Queue" val={queue.length} color={queue.length > 0 ? C.amber : C.muted} />
        <Stat label="Completed" val={done.length} color={C.green} />
        <Stat label="Mfg Orders" val={state.productionOrders.length} color={C.purple} />
      </div>

      {queue.length === 0 && done.length === 0 && (
        <Card style={{ padding: "48px 24px", textAlign: "center" }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🏭</div>
          <div style={{ color: C.muted, fontSize: 14 }}>
            No assembly requests yet — Sales Coordinator must forward an order first (Step 2)
          </div>
        </Card>
      )}

      {/* active queue */}
      {queue.map(so => {
        const bomItems = state.bom[so.prodId] || [];
        const result = bomResults[so.id];

        return (
          <Card key={so.id} style={{
            marginBottom: 16, padding: 22,
            border: result?.pass === false ? "1px solid rgba(239,68,68,.4)"
              : result?.pass === true ? "1px solid rgba(52,211,153,.4)"
                : `1px solid ${C.border}`
          }} glow={!!result}>

            {/* header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
                  <span style={{ color: C.blue, fontFamily: "monospace", fontSize: 13 }}>{so.id}</span>
                  <Badge s={so.status} />
                </div>
                <div style={{ color: C.text, fontSize: 16, fontWeight: 800, marginBottom: 3 }}>{so.prodName}</div>
                <div style={{ color: C.muted, fontSize: 12 }}>{so.dealerName} · {so.qty} units to produce · {INR(so.value)}</div>
              </div>
              <Btn onClick={() => runBom(so)}
                color="linear-gradient(135deg,#7c3aed,#a855f7)"
                style={{ boxShadow: "0 4px 18px rgba(124,58,237,.3)" }}>
                ▶ Run BOM Check
              </Btn>
            </div>

            {/* BOM requirement table */}
            <div style={{ background: C.bg0, borderRadius: 10, padding: "12px 14px", marginBottom: result ? 14 : 0 }}>
              <div style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>
                Bill of Materials — Required for {so.qty} units
              </div>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(bomItems.length, 3)}, 1fr)`, gap: 8 }}>
                {bomItems.map(item => {
                  const rm = state.rawMaterials.find(r => r.id === item.rmId);
                  const needed = item.qtyPer * so.qty;
                  const ok = rm && rm.stock >= needed;
                  return (
                    <div key={item.rmId} style={{
                      padding: "10px 12px", borderRadius: 9,
                      background: ok ? "rgba(5,46,22,.3)" : "rgba(127,29,29,.3)",
                      border: ok ? "1px solid rgba(52,211,153,.3)" : "1px solid rgba(239,68,68,.3)"
                    }}>
                      <div style={{
                        color: "#94a3b8", fontSize: 10, marginBottom: 3,
                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"
                      }}>{rm?.name}</div>
                      <div style={{ color: ok ? C.green : C.red, fontFamily: "monospace", fontSize: 13, fontWeight: 700 }}>
                        Have {rm?.stock ?? 0} / Need {needed} {rm?.unit}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* BOM result */}
            {result && !result.pass && (
              <div style={{
                background: "rgba(127,29,29,.3)", border: "1px solid rgba(239,68,68,.4)",
                borderRadius: 10, padding: "14px 16px"
              }}>
                <div style={{ color: C.red, fontSize: 14, fontWeight: 800, marginBottom: 8 }}>
                  ✗ BOM Check FAILED — Insufficient Raw Materials
                </div>
                {result.fails.map((f, i) => (
                  <div key={i} style={{ color: "#fca5a5", fontFamily: "monospace", fontSize: 12, marginBottom: 3 }}>
                    → {f.rmName}: need {f.needed}, available {f.have} (shortfall: {f.needed - f.have})
                  </div>
                ))}
                <div style={{
                  color: C.amber, fontSize: 12, marginTop: 10,
                  borderTop: "1px solid rgba(239,68,68,.2)", paddingTop: 10
                }}>
                  ⚡ Automated procurement alert sent to Inventory Manager.
                  <br />→ Login as Inventory Manager (Step 4) to generate a Purchase Order and restock materials.
                </div>
              </div>
            )}
            {result?.pass && (
              <div style={{
                background: "rgba(5,46,22,.35)", border: "1px solid rgba(52,211,153,.4)",
                borderRadius: 10, padding: "14px 16px"
              }}>
                <div style={{ color: C.green, fontSize: 14, fontWeight: 800, marginBottom: 5 }}>
                  ✅ BOM Check PASSED — Production AUTHORIZED & STARTED
                </div>
                <div style={{ color: "#86efac", fontSize: 13 }}>
                  Raw materials deducted · Finished goods stock updated · Invoice auto-generated.
                </div>
              </div>
            )}
          </Card>
        );
      })}

      {/* completed orders */}
      {done.length > 0 && (
        <>
          <div style={{
            color: C.green, fontSize: 12, fontWeight: 700, textTransform: "uppercase",
            letterSpacing: "0.08em", margin: "24px 0 10px"
          }}>
            Completed Production Runs
          </div>
          {state.productionOrders.map(po => (
            <Card key={po.id} style={{ padding: "13px 18px", marginBottom: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ color: C.purple, fontFamily: "monospace", fontSize: 13 }}>{po.id}</span>
                  <span style={{ color: C.muted, fontSize: 12, marginLeft: 12 }}>{po.prodName} · {po.qty} units · {po.startDate}</span>
                </div>
                <Badge s={po.status} />
              </div>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
//  5. INVENTORY MANAGER DASHBOARD  (Step 4)
// ════════════════════════════════════════════════════════════════
function InventoryDashboard({ state, dispatch }) {
  const [poGenerated, setPoGenerated] = useState({});  // rmId → poId (local UI feedback only)

  // ── 1. SMART LOGIC: Calculate active production demand to know exactly how much to order
  const pendingDemand = {};
  state.salesOrders
    .filter(s => ["Forwarded", "In Production"].includes(s.status))
    .forEach(so => {
      const bomItems = state.bom[so.prodId] || [];
      bomItems.forEach(item => {
        pendingDemand[item.rmId] = (pendingDemand[item.rmId] || 0) + (item.qtyPer * so.qty);
      });
    });

  // Calculate which items are low based on the reorder limit OR the new pending demand
  const lowStock = state.rawMaterials.filter(r => {
    const demand = pendingDemand[r.id] || 0;
    return r.stock < r.reorderLimit || (demand > 0 && r.stock < demand);
  });

  const genPO = (rm) => {
    const poId = gid("PO");
    const demand = pendingDemand[rm.id] || 0;

    // ── 2. SMART LOGIC: Ensure we order enough to cover pending SO demand + restore the buffer
    let qty = rm.reorderLimit * 2;
    if (rm.stock + qty < demand) {
      qty = demand - rm.stock + (rm.reorderLimit * 2);
    }

    dispatch({
      type: "GENERATE_PO", poId, rmId: rm.id, rmName: rm.name, qty,
      supplierId: "SUP-001", supplierName: "SteelWorks Global"
    });
    setPoGenerated(p => ({ ...p, [rm.id]: poId }));
  };

  return (
    <div style={{ padding: "28px 28px 40px", maxWidth: 940, margin: "0 auto" }}>
      <SectionHead title="Warehouse Management"
        sub="Step 4 — Review low-stock alerts from Production's BOM failure, generate Purchase Orders" />

      {/* critical banner */}
      {lowStock.length > 0 && (
        <div style={{
          background: "rgba(127,29,29,.2)", border: "1px solid rgba(239,68,68,.35)",
          borderRadius: 12, padding: "14px 18px", marginBottom: 20,
          display: "flex", alignItems: "center", gap: 12
        }}>
          <span style={{ fontSize: 22, animation: "wamsPulse 1.5s infinite" }}>🚨</span>
          <div>
            <div style={{ color: C.red, fontSize: 14, fontWeight: 800 }}>
              Critical Procurement Alert — {lowStock.length} material{lowStock.length > 1 ? "s" : ""} below reorder threshold or unable to meet active demand
            </div>
            <div style={{ color: "#fca5a5", fontSize: 12, marginTop: 3 }}>
              This alert was triggered by Production's BOM failure. Generate a Purchase Order to replenish stock.
            </div>
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12, marginBottom: 24 }}>
        <Stat label="Raw Materials" val={state.rawMaterials.length} />
        <Stat label="Critical Low" val={lowStock.length} color={lowStock.length > 0 ? C.red : C.green} />
        <Stat label="Purchase Orders" val={state.purchaseOrders.length} color={C.amber} />
        <Stat label="Finished Prods" val={state.products.length} color={C.green} />
      </div>

      {/* raw materials */}
      <Card style={{ overflow: "hidden", marginBottom: 20 }}>
        <div style={{ padding: "13px 20px", borderBottom: `1px solid ${C.bg2}` }}>
          <span style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em" }}>
            Raw Material Inventory
          </span>
        </div>
        {state.rawMaterials.map(rm => {
          const demand = pendingDemand[rm.id] || 0;
          const isLow = rm.stock < rm.reorderLimit || (demand > 0 && rm.stock < demand);
          const myPO = poGenerated[rm.id];

          // Dynamic calculation for the progress bar
          const targetCapacity = Math.max(rm.reorderLimit * 2, demand + rm.reorderLimit);
          const pct = Math.min(100, (rm.stock / targetCapacity) * 100);

          return (
            <div key={rm.id} style={{
              padding: "16px 20px", borderBottom: `1px solid rgba(15,23,42,.6)`,
              background: isLow ? "rgba(127,29,29,.04)" : "transparent"
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                    <span style={{ color: C.muted, fontFamily: "monospace", fontSize: 10 }}>{rm.id}</span>
                    {isLow && !myPO && (
                      <span style={{
                        padding: "2px 8px", borderRadius: 99, fontSize: 10,
                        background: "rgba(127,29,29,.35)", color: "#fca5a5", border: "1px solid rgba(239,68,68,.35)",
                        animation: "wamsPulse 1.5s infinite"
                      }}>CRITICAL LOW</span>
                    )}
                    {myPO && <span style={{ color: C.green, fontSize: 10 }}>✓ PO Generated</span>}
                  </div>
                  <div style={{ color: C.text, fontSize: 14, fontWeight: 600 }}>{rm.name}</div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ color: isLow ? C.red : C.green, fontSize: 20, fontFamily: "monospace", fontWeight: 800 }}>
                      {rm.stock}
                    </div>
                    <div style={{ color: C.muted, fontSize: 10 }}>
                      Reorder at: {rm.reorderLimit} {rm.unit}
                      {demand > 0 && <span style={{ color: C.amber, marginLeft: 8 }}>• Pending Demand: {demand} {rm.unit}</span>}
                    </div>
                  </div>

                  {isLow && !myPO && (
                    <Btn onClick={() => genPO(rm)} color="#dc2626"
                      style={{ animation: "wamsPulse 2s infinite" }}>
                      Generate PO
                    </Btn>
                  )}
                  {myPO && (
                    <span style={{
                      padding: "8px 12px", borderRadius: 10, fontFamily: "monospace", fontSize: 11,
                      background: "rgba(5,46,22,.4)", border: "1px solid rgba(52,211,153,.3)", color: C.green
                    }}>
                      {myPO} Sent
                    </span>
                  )}
                </div>
              </div>

              {/* stock bar */}
              <div style={{ width: "100%", height: 5, background: "#1e293b", borderRadius: 4, overflow: "hidden" }}>
                <div style={{
                  width: `${pct}%`, height: "100%", borderRadius: 4, transition: "width .6s ease",
                  background: isLow ? "#ef4444" : pct > 60 ? "#22c55e" : "#f59e0b"
                }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: C.muted, marginTop: 3 }}>
                <span>0</span>
                <span>Reorder limit: {rm.reorderLimit}</span>
                <span>{targetCapacity} {rm.unit} (Target)</span>
              </div>
            </div>
          );
        })}
      </Card>

      {/* finished products */}
      <Card style={{ overflow: "hidden", marginBottom: 20 }}>
        <div style={{ padding: "13px 20px", borderBottom: `1px solid ${C.bg2}` }}>
          <span style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em" }}>
            Finished Products Stock
          </span>
        </div>
        {state.products.map(p => (
          <div key={p.id} style={{
            padding: "14px 20px", borderBottom: `1px solid rgba(15,23,42,.6)`,
            display: "flex", justifyContent: "space-between", alignItems: "center"
          }}>
            <div>
              <span style={{ color: C.muted, fontFamily: "monospace", fontSize: 10 }}>{p.id}</span>
              <div style={{ color: C.text, fontSize: 14, fontWeight: 600 }}>{p.name}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ color: p.stock < 10 ? C.amber : C.green, fontFamily: "monospace", fontSize: 18, fontWeight: 700 }}>
                {p.stock} units
              </div>
              <div style={{ color: C.muted, fontSize: 11 }}>{INR(p.salePrice)}/unit</div>
            </div>
          </div>
        ))}
      </Card>

      {/* PO list */}
      {state.purchaseOrders.length > 0 && (
        <Card style={{ overflow: "hidden" }}>
          <div style={{ padding: "13px 20px", borderBottom: `1px solid ${C.bg2}` }}>
            <span style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em" }}>
              Purchase Orders — RFQ sent to Supplier
            </span>
          </div>
          {state.purchaseOrders.map(po => (
            <div key={po.id} style={{
              padding: "13px 20px", borderBottom: `1px solid rgba(15,23,42,.6)`,
              display: "flex", justifyContent: "space-between", alignItems: "center"
            }}>
              <div>
                <span style={{ color: C.amber, fontFamily: "monospace", fontSize: 13 }}>{po.id}</span>
                <div style={{ color: C.muted, fontSize: 12 }}>{po.rmName} · {po.qty} units → {po.supplierName}</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Badge s={po.status} />
                <span style={{ color: C.muted, fontSize: 11 }}>{po.date}</span>
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
//  6. SUPPLIER DASHBOARD  (Step 5)
// ════════════════════════════════════════════════════════════════
function SupplierDashboard({ state, dispatch }) {
  const supplierId = "SUP-001";
  const supplier = state.suppliers.find(s => s.id === supplierId);
  const myPOs = state.purchaseOrders.filter(po => po.supplierId === supplierId);
  const [prices, setPrices] = useState({});
  const [expanded, setExpanded] = useState(null);
  const submittedQIds = state.quotations.filter(q => q.supplierId === supplierId).map(q => q.poId);

  const submitQuote = (po) => {
    const p = Number(prices[po.id]);
    if (!p || p <= 0) return;
    const qId = gid("QT");
    dispatch({
      type: "SUBMIT_QUOTATION", qId, poId: po.id, rmName: po.rmName,
      supplierId, supplierName: supplier?.name || "", price: p
    });
    setExpanded(null);
  };

  return (
    <div style={{ padding: "28px 28px 40px", maxWidth: 940, margin: "0 auto" }}>
      <SectionHead title="Vendor Bidding Portal"
        sub={`Step 5 — ${supplier?.name} · Review RFQs from Inventory Manager and submit competitive quotes`} />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 24 }}>
        <Stat label="Open RFQs" val={myPOs.filter(p => !submittedQIds.includes(p.id)).length} color={C.amber} />
        <Stat label="Quotes Submitted" val={submittedQIds.length} color={C.blue} />
        <Stat label="Supplier Rating" val={`${supplier?.rating}/5 ★`} color={C.amber} />
      </div>

      {myPOs.length === 0 ? (
        <Card style={{ padding: "48px 24px", textAlign: "center" }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>📬</div>
          <div style={{ color: C.muted, fontSize: 14 }}>
            No RFQs received yet — Inventory Manager must generate a Purchase Order first (Step 4)
          </div>
        </Card>
      ) : (
        myPOs.map(po => {
          const submitted = submittedQIds.includes(po.id);
          const myQuote = state.quotations.find(q => q.poId === po.id && q.supplierId === supplierId);
          return (
            <Card key={po.id} style={{
              padding: 22, marginBottom: 14,
              border: submitted ? `1px solid ${C.border}` : "1px solid rgba(245,158,11,.35)"
            }}
              glow={!submitted}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
                    <span style={{ color: C.amber, fontFamily: "monospace", fontSize: 13 }}>{po.id}</span>
                    <span style={{
                      padding: "2px 10px", borderRadius: 99, fontSize: 11,
                      background: "rgba(120,53,15,.35)", color: C.amber, border: "1px solid rgba(120,53,15,.5)"
                    }}>
                      RFQ Active
                    </span>
                  </div>
                  <div style={{ color: C.text, fontSize: 16, fontWeight: 800, marginBottom: 4 }}>{po.rmName}</div>
                  <div style={{ color: C.muted, fontSize: 12 }}>
                    Quantity required: <span style={{ color: C.text, fontFamily: "monospace" }}>{po.qty} units</span> · {po.date}
                  </div>
                </div>

                {!submitted ? (
                  <Btn onClick={() => setExpanded(expanded === po.id ? null : po.id)} color="#d97706">
                    {expanded === po.id ? "Cancel" : "Submit Quote"}
                  </Btn>
                ) : (
                  <div style={{ textAlign: "right" }}>
                    <Badge s="Submitted" />
                    <div style={{ color: C.green, fontFamily: "monospace", fontSize: 12, marginTop: 5 }}>
                      ₹{myQuote?.price}/unit
                    </div>
                  </div>
                )}
              </div>

              {expanded === po.id && (
                <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${C.bg2}` }}>
                  <div style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
                    Enter your competitive bid price for {po.rmName} ({po.qty} units):
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: C.muted, fontSize: 11, marginBottom: 4 }}>Price per unit (₹)</div>
                      <Input type="number" value={prices[po.id] || ""} placeholder="e.g. 450"
                        onChange={e => setPrices(p => ({ ...p, [po.id]: e.target.value }))} />
                    </div>
                    <Btn onClick={() => submitQuote(po)} color="#d97706"
                      style={{ alignSelf: "flex-end" }}>
                      Submit ₹{prices[po.id] || "—"}
                    </Btn>
                  </div>
                </div>
              )}
            </Card>
          );
        })
      )}

      {/* submitted quotes history */}
      {state.quotations.filter(q => q.supplierId === supplierId).length > 0 && (
        <>
          <div style={{
            color: C.muted, fontSize: 12, fontWeight: 700, textTransform: "uppercase",
            letterSpacing: "0.08em", margin: "24px 0 10px"
          }}>
            My Submitted Quotations
          </div>
          {state.quotations.filter(q => q.supplierId === supplierId).map(q => (
            <Card key={q.id} style={{ padding: "13px 18px", marginBottom: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ color: C.amber, fontFamily: "monospace", fontSize: 13 }}>{q.id}</span>
                  <span style={{ color: C.muted, fontSize: 12, marginLeft: 12 }}>{q.rmName} · Valid: {q.validDate}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ color: C.green, fontFamily: "monospace", fontSize: 14, fontWeight: 700 }}>₹{q.price}/unit</span>
                  <Badge s="Submitted" />
                </div>
              </div>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
//  7. ADMIN EXECUTIVE OVERVIEW  (Step 7)
// ════════════════════════════════════════════════════════════════
function AdminDashboard({ state, dispatch }) {
  const [tab, setTab] = useState("pipeline");
  const tabs = [
    { id: "pipeline", label: "🔄 Live Pipeline" },
    { id: "sales", label: "🛒 Sales Orders" },
    { id: "inventory", label: "📦 Inventory" },
    { id: "production", label: "⚙️ Production" },
    { id: "suppliers", label: "🔧 Suppliers" },
    { id: "finance", label: "💰 Finance" },
  ];

  const totalRev = state.invoices.reduce((s, i) => s + i.amount, 0);
  const paidRev = state.invoices.filter(i => i.paymentStatus === "Paid").reduce((s, i) => s + i.amount, 0);
  const lowRM = state.rawMaterials.filter(r => r.stock < r.reorderLimit);

  return (
    <div style={{ padding: "28px 28px 40px", maxWidth: 1100, margin: "0 auto" }}>
      <SectionHead title="Executive Overview"
        sub="Step 7 — Real-time view of the entire Order-to-Cash and Procure-to-Pay pipeline" />

      {/* top KPIs */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 10, marginBottom: 24 }}>
        <Stat label="Sales Orders" val={state.salesOrders.length} />
        <Stat label="Completed" val={state.salesOrders.filter(s => s.status === "Completed").length} color={C.green} />
        <Stat label="Mfg Orders" val={state.productionOrders.length} color={C.purple} />
        <Stat label="Purchase Orders" val={state.purchaseOrders.length} color={C.amber} />
        <Stat label="Invoiced" val={INR(totalRev)} color={C.blue} />
        <Stat label="Low-Stock RMs" val={lowRM.length} color={lowRM.length > 0 ? C.red : C.green} />
      </div>

      {/* tabs */}
      <div style={{
        display: "flex", gap: 4, padding: 5, background: C.bg1,
        borderRadius: 14, border: `1px solid ${C.bg2}`, width: "fit-content", marginBottom: 18, flexWrap: "wrap"
      }}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{
            padding: "8px 16px", borderRadius: 10, border: "none",
            background: tab === t.id ? "#2563eb" : "transparent",
            color: tab === t.id ? "white" : C.muted,
            fontWeight: 700, fontSize: 12, cursor: "pointer", transition: "all .15s",
          }}>{t.label}</button>
        ))}
      </div>

      <Card style={{ overflow: "hidden" }}>

        {/* ── PIPELINE TAB ── */}
        {tab === "pipeline" && (
          <div style={{ padding: 24 }}>
            <div style={{ color: C.muted, fontSize: 12, marginBottom: 20 }}>
              This tab shows the live status of every entity in the system — proving the whole pipeline is connected.
            </div>
            {/* pipeline flow */}
            <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap", marginBottom: 24 }}>
              {[
                { label: "Dealer", count: state.dealers.length, color: "#06b6d4" },
                { label: "Sales Orders", count: state.salesOrders.length, color: C.blue },
                { label: "Production", count: state.productionOrders.length, color: C.purple },
                { label: "Purchase Orders", count: state.purchaseOrders.length, color: C.amber },
                { label: "Quotations", count: state.quotations.length, color: C.orange },
                { label: "Invoices", count: state.invoices.length, color: C.green },
              ].map((s, i, arr) => (
                <div key={s.label} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <div style={{
                    padding: "10px 18px", borderRadius: 10, background: `${s.color}18`,
                    border: `1px solid ${s.color}40`, textAlign: "center"
                  }}>
                    <div style={{ color: s.color, fontSize: 20, fontWeight: 800, fontFamily: "monospace" }}>{s.count}</div>
                    <div style={{ color: C.muted, fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>{s.label}</div>
                  </div>
                  {i < arr.length - 1 && <span style={{ color: C.muted, fontSize: 18 }}>→</span>}
                </div>
              ))}
            </div>

            {/* recent notifications (system activity log) */}
            <div style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10 }}>
              System Activity Log
            </div>
            {state.notifications.length === 0
              ? <div style={{ color: "#334155", fontSize: 13, padding: "20px 0" }}>No activity yet</div>
              : state.notifications.slice(0, 8).map(n => (
                <div key={n.id} style={{
                  padding: "10px 14px", borderRadius: 9, marginBottom: 6,
                  background: n.type === "danger" ? "rgba(127,29,29,.2)" : n.type === "success" ? "rgba(5,46,22,.2)" : "rgba(30,58,138,.1)",
                  border: `1px solid ${n.type === "danger" ? "rgba(239,68,68,.2)" : n.type === "success" ? "rgba(52,211,153,.15)" : "rgba(96,165,250,.1)"}`,
                }}>
                  <div style={{ color: n.type === "danger" ? C.red : n.type === "success" ? C.green : C.blue, fontSize: 12 }}>{n.msg}</div>
                  <div style={{ color: C.muted, fontSize: 10, marginTop: 2 }}>{n.time}</div>
                </div>
              ))
            }
          </div>
        )}

        {/* ── SALES ORDERS TAB ── */}
        {tab === "sales" && (
          <>
            <div style={{ padding: "13px 20px", borderBottom: `1px solid ${C.bg2}` }}>
              <span style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em" }}>All Sales Orders</span>
            </div>
            {state.salesOrders.length === 0
              ? <div style={{ padding: 48, textAlign: "center", color: "#334155", fontSize: 13 }}>No data yet</div>
              : state.salesOrders.map(so => (
                <div key={so.id} style={{
                  padding: "14px 20px", borderBottom: `1px solid rgba(15,23,42,.6)`,
                  display: "flex", justifyContent: "space-between", alignItems: "center"
                }}>
                  <div>
                    <span style={{ color: C.blue, fontFamily: "monospace", fontSize: 13 }}>{so.id}</span>
                    <div style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{so.dealerName} · {so.prodName} × {so.qty} · {so.date}</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span style={{ color: C.text, fontFamily: "monospace" }}>{INR(so.value)}</span>
                    <Badge s={so.status} />
                  </div>
                </div>
              ))
            }
          </>
        )}

        {/* ── INVENTORY TAB ── */}
        {tab === "inventory" && (
          <div style={{ padding: 24, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
            <div>
              <div style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 14 }}>Finished Products</div>
              {state.products.map(p => (
                <div key={p.id} style={{
                  display: "flex", justifyContent: "space-between", padding: "10px 0",
                  borderBottom: `1px solid ${C.bg2}`
                }}>
                  <div>
                    <div style={{ color: C.text, fontSize: 13 }}>{p.name}</div>
                    <div style={{ color: C.muted, fontSize: 11, fontFamily: "monospace" }}>{p.id}</div>
                  </div>
                  <div style={{ color: p.stock < 10 ? C.amber : C.green, fontFamily: "monospace", fontSize: 15, fontWeight: 700 }}>
                    {p.stock} units
                  </div>
                </div>
              ))}
            </div>
            <div>
              <div style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 14 }}>Raw Materials</div>
              {state.rawMaterials.map(r => (
                <div key={r.id} style={{
                  display: "flex", justifyContent: "space-between", padding: "10px 0",
                  borderBottom: `1px solid ${C.bg2}`
                }}>
                  <div>
                    <div style={{ color: C.text, fontSize: 13 }}>{r.name}</div>
                    <div style={{ color: C.muted, fontSize: 11 }}>Reorder at {r.reorderLimit} {r.unit}</div>
                  </div>
                  <div style={{ color: r.stock < r.reorderLimit ? C.red : C.green, fontFamily: "monospace", fontSize: 15, fontWeight: 700 }}>
                    {r.stock} {r.unit}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── PRODUCTION TAB ── */}
        {tab === "production" && (
          <>
            <div style={{ padding: "13px 20px", borderBottom: `1px solid ${C.bg2}` }}>
              <span style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em" }}>Production Orders</span>
            </div>
            {state.productionOrders.length === 0
              ? <div style={{ padding: 48, textAlign: "center", color: "#334155", fontSize: 13 }}>No production orders yet</div>
              : state.productionOrders.map(po => (
                <div key={po.id} style={{
                  padding: "14px 20px", borderBottom: `1px solid rgba(15,23,42,.6)`,
                  display: "flex", justifyContent: "space-between", alignItems: "center"
                }}>
                  <div>
                    <span style={{ color: C.purple, fontFamily: "monospace", fontSize: 13 }}>{po.id}</span>
                    <div style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{po.prodName} · {po.qty} units · Started: {po.startDate}</div>
                  </div>
                  <Badge s={po.status} />
                </div>
              ))
            }
          </>
        )}

        {/* ── SUPPLIERS TAB ── */}
        {tab === "suppliers" && (
          <div style={{ padding: 24, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
            <div>
              <div style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 14 }}>Supplier Directory</div>
              {state.suppliers.map(s => (
                <div key={s.id} style={{ padding: "12px 14px", background: C.bg2, borderRadius: 10, marginBottom: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ color: C.text, fontSize: 13, fontWeight: 700 }}>{s.name}</span>
                    <span style={{ color: C.amber }}>{"★".repeat(s.rating)}{"☆".repeat(5 - s.rating)}</span>
                  </div>
                  <span style={{ color: C.muted, fontFamily: "monospace", fontSize: 11 }}>{s.id} · {s.contact}</span>
                </div>
              ))}
            </div>
            <div>
              <div style={{ color: C.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 14 }}>
                Quotations Received ({state.quotations.length})
              </div>
              {state.quotations.length === 0
                ? <div style={{ color: "#334155", fontSize: 12 }}>None submitted yet</div>
                : state.quotations.map(q => (
                  <div key={q.id} style={{ padding: "12px 14px", background: C.bg2, borderRadius: 10, marginBottom: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <span style={{ color: C.text, fontSize: 13, fontWeight: 700 }}>{q.rmName}</span>
                      <span style={{ color: C.green, fontFamily: "monospace", fontSize: 14, fontWeight: 700 }}>₹{q.price}/unit</span>
                    </div>
                    <div style={{ color: C.muted, fontSize: 11 }}>{q.supplierName} · {q.id} · Valid: {q.validDate}</div>
                  </div>
                ))
              }
            </div>
          </div>
        )}

        {/* ── FINANCE TAB ── */}
        {tab === "finance" && (
          <div style={{ padding: 24 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 20 }}>
              {[
                ["Total Invoiced", INR(totalRev), C.blue],
                ["Collected (Paid)", INR(paidRev), C.green],
                ["Outstanding", INR(totalRev - paidRev), C.amber],
              ].map(([l, v, c]) => (
                <div key={l} style={{ padding: 16, background: C.bg2, borderRadius: 12 }}>
                  <div style={{ color: C.muted, fontSize: 11, marginBottom: 4 }}>{l}</div>
                  <div style={{ color: c, fontSize: 20, fontFamily: "monospace", fontWeight: 700 }}>{v}</div>
                </div>
              ))}
            </div>
            {state.invoices.length === 0
              ? <div style={{ color: "#334155", fontSize: 13, textAlign: "center", padding: "24px 0" }}>No invoices yet</div>
              : state.invoices.map(inv => (
                <div key={inv.id} style={{
                  padding: "12px 0", borderBottom: `1px solid ${C.bg2}`,
                  display: "flex", justifyContent: "space-between", alignItems: "center"
                }}>
                  <div>
                    <span style={{ color: C.blue, fontFamily: "monospace", fontSize: 13 }}>{inv.id}</span>
                    <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>{inv.dealerName} · SO: {inv.soId} · {inv.date}</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span style={{ color: C.text, fontFamily: "monospace" }}>{INR(inv.amount)}</span>
                    <Badge s={inv.paymentStatus} />
                    {inv.paymentStatus === "Unpaid" && (
                      <Btn onClick={() => dispatch({ type: "MARK_PAID", invId: inv.id })}
                        color="#059669" style={{ padding: "5px 12px", fontSize: 11 }}>
                        Mark Paid
                      </Btn>
                    )}
                  </div>
                </div>
              ))
            }
          </div>
        )}

      </Card>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
//  ROOT APP — single useReducer, shared state, no double-state bug
// ════════════════════════════════════════════════════════════════
export default function App() {
  const [state, dispatch] = useReducer(reducer, INIT);
  const [user, setUser] = useState(null);

  const handleLogin = roleInfo => setUser(roleInfo);
  const handleLogout = () => setUser(null);

  if (!user) return <LoginPage onLogin={setUser} state={state} dispatch={dispatch} />;
  const dashboard = () => {
    switch (user.role) {
      case "Dealer": return <DealerDashboard state={state} dispatch={dispatch} />;
      case "Sales Coordinator": return <SalesDashboard state={state} dispatch={dispatch} />;
      case "Production Manager": return <ProductionDashboard state={state} dispatch={dispatch} />;
      case "Inventory Manager": return <InventoryDashboard state={state} dispatch={dispatch} />;
      case "Supplier": return <SupplierDashboard state={state} dispatch={dispatch} />;
      case "Admin": return <AdminDashboard state={state} dispatch={dispatch} />;
      default: return null;
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: C.bg0, fontFamily: "'SF Pro Display','Segoe UI',system-ui,sans-serif" }}>
      <style>{`
        * { box-sizing: border-box; margin:0; padding:0; }
        @keyframes wamsPulse { 0%,100%{opacity:1} 50%{opacity:.45} }
        ::-webkit-scrollbar { width:4px; height:4px; }
        ::-webkit-scrollbar-track { background:#0f172a; }
        ::-webkit-scrollbar-thumb { background:#334155; border-radius:4px; }
        select option { background:#1e293b; color:#e2e8f0; }
        button:active { transform: scale(.97); }
        input[type=number]::-webkit-inner-spin-button { opacity:.4; }
      `}</style>

      {/* ambient background glows */}
      <div style={{ position: "fixed", inset: 0, pointerEvents: "none", overflow: "hidden", zIndex: 0 }}>
        <div style={{
          position: "absolute", top: "10%", left: "20%", width: 600, height: 600,
          background: "rgba(59,130,246,.03)", borderRadius: "50%", filter: "blur(80px)"
        }} />
        <div style={{
          position: "absolute", bottom: "10%", right: "15%", width: 500, height: 500,
          background: "rgba(99,102,241,.03)", borderRadius: "50%", filter: "blur(80px)"
        }} />
      </div>

      <div style={{ position: "relative", zIndex: 1 }}>
        <TopNav
          role={user.role}
          onLogout={handleLogout}
          notifs={state.notifications}
          onClear={() => dispatch({ type: "CLEAR_NOTIFS" })}
        />
        <main>{dashboard()}</main>
      </div>
    </div>
  );
}