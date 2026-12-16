import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addTaskComment,
  collectClientMetadata,
  createTask,
  fetchTaskComments,
  fetchTasks,
  fetchUserProfile,
  registerUser,
  updateTaskStatus,
} from "./api";
import "./index.css";

const STATUSES = ["Pending", "In Progress", "Completed", "Blocked"];

const PASTEL_TONES = [
  "pastel-lavender",
  "pastel-peach",
  "pastel-mint",
  "pastel-rose",
];

const DOT_TONES = {
  Pending: "#d97706",
  "In Progress": "#7c3aed",
  Completed: "#16a34a",
  Blocked: "#dc2626",
};

const TRASH_STORAGE_KEY = "taskflow_trashed_tasks_v1";

function isPrivilegedRole(roleValue) {
  const normalized = String(roleValue || "").trim().toLowerCase();
  return normalized === "admin" || normalized === "manager";
}

function loadTrashedTasks() {
  try {
    const raw = localStorage.getItem(TRASH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveTrashedTasks(items) {
  try {
    localStorage.setItem(TRASH_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export default function App() {
  const [activeUser, setActiveUser] = useState(null);
  const [profileData, setProfileData] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [trashedTasks, setTrashedTasks] = useState(() => loadTrashedTasks());
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [comments, setComments] = useState([]);
  const [activeSection, setActiveSection] = useState("kanban");
  const [onlyMyTasks, setOnlyMyTasks] = useState(true);

  const [mode, setMode] = useState("register");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("member");

  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState("Medium");
  const [projectId, setProjectId] = useState(1);

  const [commentText, setCommentText] = useState("");
  const [attachmentLabel, setAttachmentLabel] = useState("");

  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const clientMeta = useMemo(() => collectClientMetadata(), []);

  const canViewAllTasks = useMemo(
    () => isPrivilegedRole(activeUser?.role),
    [activeUser?.role]
  );

  const effectiveOnlyMyTasks = canViewAllTasks ? onlyMyTasks : true;

  useEffect(() => {
    saveTrashedTasks(trashedTasks);
  }, [trashedTasks]);

  const refreshAll = useCallback(
    async (currentUserObj = activeUser, filterMine = onlyMyTasks) => {
      const targetUsername =
        typeof currentUserObj === "string" ? currentUserObj : currentUserObj?.username;
      const targetUserId =
        typeof currentUserObj === "object" && currentUserObj ? currentUserObj.id : activeUser?.id;
      const targetRole =
        typeof currentUserObj === "object" && currentUserObj
          ? currentUserObj.role
          : activeUser?.role;

      const privileged = isPrivilegedRole(targetRole);
      const shouldFilterMine = privileged ? Boolean(filterMine) : true;

      try {
        const [taskList, prof] = await Promise.all([
          fetchTasks(),
          targetUsername ? fetchUserProfile(targetUsername) : Promise.resolve(null),
        ]);

        if (prof) {
          setProfileData(prof);
        }

        const currentTrash = loadTrashedTasks();
        const trashedIds = new Set(currentTrash.map((item) => item.id));
        const activeList = taskList.filter((t) => !trashedIds.has(t.id));

        const resolvedUserId = prof?.user?.id ?? targetUserId;
        const filteredList =
          shouldFilterMine && resolvedUserId
            ? activeList.filter(
                (t) =>
                  t.assignee_id === resolvedUserId ||
                  t.user_id === resolvedUserId ||
                  t.created_by_id === resolvedUserId
              )
            : activeList;

        setTasks(filteredList);
      } catch (err) {
        setErrorMessage(err?.response?.data?.detail || "לא ניתן לרענן את הנתונים מהשרת.");
      }
    },
    [activeUser, onlyMyTasks]
  );

  useEffect(() => {
    if (selectedTaskId) {
      fetchTaskComments(selectedTaskId)
        .then(setComments)
        .catch(() => setComments([]));
    } else {
      setComments([]);
    }
  }, [selectedTaskId]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setErrorMessage("");
    setStatusMessage("");
    setLoading(true);
    try {
      if (mode === "register") {
        const res = await registerUser({
          username: username.trim(),
          email: email.trim(),
          full_name: fullName.trim(),
          role,
          metadata: clientMeta,
        });
        const initialMine = true;
        setOnlyMyTasks(initialMine);
        setActiveUser(res.user);
        setStatusMessage(`המשתמש ${res.user.full_name} נרשם בהצלחה ותיעוד הכניסה נשמר ב-MongoDB.`);
        await refreshAll(res.user, initialMine);
      } else {
        const prof = await fetchUserProfile(username.trim());
        const initialMine = true;
        setOnlyMyTasks(initialMine);
        setActiveUser(prof.user);
        setProfileData(prof);
        await refreshAll(prof.user, initialMine);
        setStatusMessage(`ברוך שובך, ${prof.user.full_name}!`);
      }
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "אירעה שגיאה במהלך הפעולה.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    if (!activeUser) return;
    setErrorMessage("");
    setStatusMessage("");
    try {
      const created = await createTask({
        title: taskTitle.trim(),
        description: taskDesc.trim() || null,
        priority: taskPriority,
        project_id: Number(projectId) || 1,
        assignee_id: activeUser.id,
        actor_username: activeUser.username,
        metadata: clientMeta,
      });
      setTaskTitle("");
      setTaskDesc("");
      setSelectedTaskId(created.id);
      setStatusMessage(`המשימה "${created.title}" נוצרה בסטטוס Pending.`);
      await refreshAll(activeUser, effectiveOnlyMyTasks);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "לא ניתן ליצור משימה.");
    }
  }

  async function handleStatusChange(taskId, nextStatus) {
    setErrorMessage("");
    try {
      await updateTaskStatus(taskId, {
        status: nextStatus,
        actor_username: activeUser?.username,
        metadata: clientMeta,
      });
      setStatusMessage("סטטוס המשימה עודכן בהצלחה.");
      await refreshAll(activeUser, effectiveOnlyMyTasks);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "לא ניתן לעדכן את סטטוס המשימה.");
    }
  }

  function handleMoveToTrash(task) {
    const nextTrash = [
      {
        ...task,
        trashedBy: activeUser?.username || "guest",
        trashedAt: new Date().toISOString(),
      },
      ...trashedTasks.filter((item) => item.id !== task.id),
    ];
    setTrashedTasks(nextTrash);
    saveTrashedTasks(nextTrash);
    setTasks((prev) => prev.filter((item) => item.id !== task.id));
    if (selectedTaskId === task.id) {
      setSelectedTaskId(null);
    }
    setStatusMessage(`המשימה "${task.title}" הועברה לסל המחזור.`);
  }

  async function handleRestoreFromTrash(trashedItem) {
    const nextTrash = trashedTasks.filter((item) => item.id !== trashedItem.id);
    setTrashedTasks(nextTrash);
    saveTrashedTasks(nextTrash);
    setStatusMessage(`המשימה "${trashedItem.title}" שוחזרה מ-סל המחזור.`);
    await refreshAll(activeUser, effectiveOnlyMyTasks);
  }

  function handleDeletePermanently(taskId) {
    const nextTrash = trashedTasks.filter((item) => item.id !== taskId);
    setTrashedTasks(nextTrash);
    saveTrashedTasks(nextTrash);
    setStatusMessage("המשימה נמחקה לצמיתות מסל המחזור.");
  }

  async function handleAddComment(e) {
    e.preventDefault();
    if (!selectedTaskId || !commentText.trim() || !activeUser) return;
    setErrorMessage("");
    try {
      const attachments = attachmentLabel.trim()
        ? [{ name: attachmentLabel.trim(), type: "note" }]
        : [];
      await addTaskComment(selectedTaskId, {
        user_id: activeUser.id,
        username: activeUser.username,
        comment_text: commentText.trim(),
        attachments,
      });
      setCommentText("");
      setAttachmentLabel("");
      const updatedComments = await fetchTaskComments(selectedTaskId);
      setComments(updatedComments);
      await refreshAll(activeUser, effectiveOnlyMyTasks);
    } catch (err) {
      setErrorMessage(err?.response?.data?.detail || "לא ניתן להוסיף תגובה.");
    }
  }

  async function handleToggleMineFilter() {
    if (!canViewAllTasks) return;
    const nextMine = !onlyMyTasks;
    setOnlyMyTasks(nextMine);
    await refreshAll(activeUser, nextMine);
  }

  function handleLogout() {
    setActiveUser(null);
    setProfileData(null);
    setSelectedTaskId(null);
    setActiveSection("kanban");
    setOnlyMyTasks(true);
  }

  const visibleTrashedTasks = useMemo(() => {
    if (!effectiveOnlyMyTasks || !activeUser?.id) return trashedTasks;
    return trashedTasks.filter(
      (t) =>
        t.assignee_id === activeUser.id ||
        t.user_id === activeUser.id ||
        t.created_by_id === activeUser.id ||
        t.trashedBy === activeUser.username
    );
  }, [trashedTasks, effectiveOnlyMyTasks, activeUser]);

  const userInitials = (activeUser?.full_name || "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      dir="rtl"
      lang="he"
      className="notranslate"
      translate="no"
      style={{ minHeight: "100vh", width: "100%", fontStyle: "normal" }}
    >
      {statusMessage && (
        <div
          style={{
            margin: "12px 20px 0",
            padding: "11px 16px",
            borderRadius: "12px",
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#065f46",
            fontWeight: 600,
            fontSize: "0.9rem",
            fontStyle: "normal",
          }}
        >
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          style={{
            margin: "12px 20px 0",
            padding: "11px 16px",
            borderRadius: "12px",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
            fontWeight: 600,
            fontSize: "0.9rem",
            fontStyle: "normal",
          }}
        >
          {errorMessage}
        </div>
      )}

      {!activeUser ? (
        <div className="ref-auth-screen">
          <div className="ref-auth-card">
            <aside className="ref-auth-side" dir="ltr">
              <div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    padding: "6px 12px",
                    borderRadius: "999px",
                    background: "rgba(255,255,255,0.18)",
                    fontSize: "0.8rem",
                    fontWeight: 700,
                  }}
                >
                  <span>✦</span>
                  <span>TaskFlow Studio</span>
                </div>

                <h1
                  style={{
                    margin: "20px 0 12px",
                    fontSize: "2.1rem",
                    fontWeight: 800,
                    lineHeight: 1.2,
                  }}
                >
                  Organize Tasks & Track Every Action
                </h1>

                <p
                  style={{
                    margin: 0,
                    fontSize: "0.96rem",
                    lineHeight: 1.65,
                    color: "rgba(255,255,255,0.9)",
                  }}
                >
                  Unified workspace powered by FastAPI, SQL Server, and MongoDB audit logs.
                </p>
              </div>

              <div className="ref-auth-pills">
                <div className="ref-auth-pill">
                  <div style={{ fontSize: "1.05rem", marginBottom: "4px" }}>▦</div>
                  <div>Kanban Board & Live Status</div>
                </div>
                <div className="ref-auth-pill">
                  <div style={{ fontSize: "1.05rem", marginBottom: "4px" }}>◈</div>
                  <div>MongoDB Audit & Threads</div>
                </div>
              </div>
            </aside>

            <section className="ref-auth-form-pane">
              <div style={{ marginBottom: "18px" }}>
                <h2 style={{ margin: "0 0 4px", fontSize: "1.5rem", fontWeight: 700, fontStyle: "normal" }}>
                  {mode === "register" ? "הרשמת משתמש חדש" : "כניסה לחשבון קיים"}
                </h2>
                <p
                  dir="ltr"
                  style={{
                    margin: 0,
                    fontSize: "0.85rem",
                    color: "var(--text-muted)",
                    textAlign: "right",
                  }}
                >
                  FastAPI · React · SQL Server · MongoDB
                </p>
              </div>

              <div className="ref-tabs">
                <button
                  type="button"
                  className={mode === "register" ? "ref-tab active" : "ref-tab"}
                  onClick={() => {
                    setMode("register");
                    setErrorMessage("");
                  }}
                >
                  הרשמת משתמש חדש
                </button>
                <button
                  type="button"
                  className={mode === "login" ? "ref-tab active" : "ref-tab"}
                  onClick={() => {
                    setMode("login");
                    setErrorMessage("");
                  }}
                >
                  כניסה לחשבון קיים
                </button>
              </div>

              <form
                onSubmit={handleAuthSubmit}
                style={{ display: "flex", flexDirection: "column", gap: "16px" }}
              >
                <div className="ref-grid-2">
                  <label className={mode === "login" ? "ref-field full" : "ref-field"}>
                    <span>שם משתמש (Username)</span>
                    <input
                      className="ref-input"
                      dir="ltr"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="lina_dev"
                    />
                  </label>

                  {mode === "register" && (
                    <>
                      <label className="ref-field">
                        <span>כתובת אימייל</span>
                        <input
                          className="ref-input"
                          dir="ltr"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="lina@example.com"
                        />
                      </label>

                      <label className="ref-field">
                        <span>שם מלא</span>
                        <input
                          className="ref-input"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="לינה קאסם"
                        />
                      </label>

                      <label className="ref-field">
                        <span>תפקיד במערכת</span>
                        <select
                          className="ref-input"
                          dir="ltr"
                          value={role}
                          onChange={(e) => setRole(e.target.value)}
                        >
                          <option value="member">Member</option>
                          <option value="manager">Manager</option>
                          <option value="admin">Admin</option>
                        </select>
                      </label>
                    </>
                  )}
                </div>

                <div className="ref-meta-bar">
                  <span>נתוני מכשיר ודפדפן (MongoDB):</span>
                  <span dir="ltr" style={{ fontWeight: 600, color: "#334155" }}>
                    {clientMeta.os} · {clientMeta.browser} · {clientMeta.screen_resolution}
                  </span>
                </div>

                <button type="submit" className="ref-submit-btn" disabled={loading}>
                  {loading
                    ? "שולח נתונים..."
                    : mode === "register"
                      ? "יצירת חשבון"
                      : "כניסה ללוח הבקרה"}
                </button>
              </form>
            </section>
          </div>
        </div>
      ) : (
        <div className="ref-workspace">
          <aside className="ref-sidebar">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                paddingBottom: "14px",
                marginBottom: "4px",
                borderBottom: "1px solid var(--border-color)",
              }}
            >
              <div
                dir="ltr"
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "11px",
                  background: "linear-gradient(135deg, #818cf8 0%, #6366f1 100%)",
                  color: "#ffffff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 700,
                }}
              >
                ✦
              </div>
              <div>
                <div dir="ltr" style={{ fontWeight: 700, fontSize: "1.02rem", textAlign: "right" }}>
                  TaskFlow
                </div>
                <div dir="ltr" style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
                  SQL · MongoDB
                </div>
              </div>
            </div>

            <button
              type="button"
              className={activeSection === "kanban" ? "ref-nav-item active" : "ref-nav-item"}
              onClick={() => setActiveSection("kanban")}
            >
              <span>▦</span>
              <span>לוח משימות (Kanban)</span>
            </button>

            <button
              type="button"
              className={activeSection === "comments" ? "ref-nav-item active" : "ref-nav-item"}
              onClick={() => setActiveSection("comments")}
            >
              <span>✎</span>
              <span>תגובות המשימה</span>
            </button>

            <button
              type="button"
              className={activeSection === "logs" ? "ref-nav-item active" : "ref-nav-item"}
              onClick={() => setActiveSection("logs")}
            >
              <span>◈</span>
              <span>יומן MongoDB Audit</span>
            </button>

            <button
              type="button"
              className={activeSection === "trash" ? "ref-nav-item active" : "ref-nav-item"}
              onClick={() => setActiveSection("trash")}
            >
              <span>🗑️</span>
              <span>סל מחזור ({visibleTrashedTasks.length})</span>
            </button>

            <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: "10px" }}>
              <div
                style={{
                  padding: "11px 12px",
                  borderRadius: "14px",
                  background: "#f8fafc",
                  border: "1px solid var(--border-color)",
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <div
                  dir="ltr"
                  style={{
                    width: "34px",
                    height: "34px",
                    borderRadius: "999px",
                    background: "#eef2ff",
                    color: "#4f46e5",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    fontSize: "0.82rem",
                    flexShrink: 0,
                  }}
                >
                  {userInitials}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontStyle: "normal",
                      fontSize: "0.88rem",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {activeUser.full_name}
                  </div>
                  <div
                    dir="ltr"
                    style={{
                      fontSize: "0.76rem",
                      color: "var(--text-muted)",
                      textAlign: "right",
                    }}
                  >
                    @{activeUser.username}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                style={{
                  padding: "9px 12px",
                  borderRadius: "11px",
                  border: "1px solid #fecaca",
                  background: "#fef2f2",
                  color: "#b91c1c",
                  fontWeight: 700,
                  fontSize: "0.85rem",
                  cursor: "pointer",
                }}
              >
                התנתקות
              </button>
            </div>
          </aside>

          <main className="ref-main">
            <header className="ref-surface ref-header">
              <div>
                <h1
                  style={{
                    margin: "0 0 3px",
                    fontSize: "1.35rem",
                    fontWeight: 600,
                    fontStyle: "normal",
                  }}
                >
                  שלום {activeUser.full_name}
                </h1>
                <span dir="ltr" style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                  FastAPI · React · SQL Server · MongoDB
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                {canViewAllTasks && (
                  <button
                    type="button"
                    onClick={handleToggleMineFilter}
                    className="ref-action-btn"
                    style={{
                      padding: "6px 12px",
                      background: effectiveOnlyMyTasks ? "#eef2ff" : "#ffffff",
                      color: effectiveOnlyMyTasks ? "#4f46e5" : "#334155",
                      borderColor: effectiveOnlyMyTasks ? "#a5b4fc" : "#cbd5e1",
                    }}
                  >
                    {effectiveOnlyMyTasks ? "הצג כל המשימות" : "המשימות שלי בלבד"}
                  </button>
                )}
                <span
                  dir="ltr"
                  style={{
                    padding: "6px 12px",
                    borderRadius: "999px",
                    background: "#f1f5f9",
                    color: "#334155",
                    fontWeight: 700,
                    fontSize: "0.8rem",
                  }}
                >
                  {activeUser.role}
                </span>
                <span
                  dir="ltr"
                  style={{
                    padding: "6px 13px",
                    borderRadius: "999px",
                    background: "#eef2ff",
                    color: "#4f46e5",
                    fontWeight: 700,
                    fontSize: "0.82rem",
                  }}
                >
                  {tasks.length} Tasks
                </span>
              </div>
            </header>

            <section className="ref-stats-grid">
              <div className="ref-stat-card">
                <div>
                  <div dir="ltr" style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: 600 }}>
                    Total Tasks
                  </div>
                  <div style={{ fontSize: "1.7rem", fontWeight: 700, marginTop: "3px" }}>
                    {effectiveOnlyMyTasks
                      ? tasks.length
                      : (profileData?.task_stats?.total ?? tasks.length)}
                  </div>
                </div>
                <div className="ref-stat-badge" style={{ background: "#eef2ff", color: "#4f46e5" }}>
                  Σ
                </div>
              </div>

              <div className="ref-stat-card">
                <div>
                  <div dir="ltr" style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: 600 }}>
                    Pending
                  </div>
                  <div style={{ fontSize: "1.7rem", fontWeight: 700, marginTop: "3px" }}>
                    {effectiveOnlyMyTasks
                      ? tasks.filter((t) => t.status === "Pending").length
                      : (profileData?.task_stats?.pending ?? 0)}
                  </div>
                </div>
                <div className="ref-stat-badge" style={{ background: "#fef3c7", color: "#b45309" }}>
                  ◷
                </div>
              </div>

              <div className="ref-stat-card">
                <div>
                  <div dir="ltr" style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: 600 }}>
                    In Progress
                  </div>
                  <div style={{ fontSize: "1.7rem", fontWeight: 700, marginTop: "3px" }}>
                    {effectiveOnlyMyTasks
                      ? tasks.filter((t) => t.status === "In Progress").length
                      : (profileData?.task_stats?.in_progress ?? 0)}
                  </div>
                </div>
                <div className="ref-stat-badge" style={{ background: "#ede9fe", color: "#6d28d9" }}>
                  ⚡
                </div>
              </div>

              <div className="ref-stat-card">
                <div>
                  <div dir="ltr" style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: 600 }}>
                    Completed
                  </div>
                  <div style={{ fontSize: "1.7rem", fontWeight: 700, marginTop: "3px" }}>
                    {effectiveOnlyMyTasks
                      ? tasks.filter((t) => t.status === "Completed").length
                      : (profileData?.task_stats?.completed ?? 0)}
                  </div>
                </div>
                <div className="ref-stat-badge" style={{ background: "#dcfce7", color: "#15803d" }}>
                  ✓
                </div>
              </div>
            </section>

            <section className="ref-surface">
              <h2 style={{ margin: "0 0 12px", fontSize: "1.05rem", fontWeight: 600, fontStyle: "normal" }}>
                הוספת משימה חדשה
              </h2>
              <form
                onSubmit={handleCreateTask}
                style={{
                  display: "grid",
                  gridTemplateColumns: "2fr 2fr 90px 130px auto",
                  gap: "10px",
                  alignItems: "center",
                }}
              >
                <input
                  className="ref-input"
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="כותרת המשימה..."
                />
                <input
                  className="ref-input"
                  type="text"
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="תיאור קצר..."
                />
                <input
                  className="ref-input"
                  dir="ltr"
                  type="number"
                  min={1}
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  title="Project ID"
                />
                <select
                  className="ref-input"
                  dir="ltr"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value)}
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
                <button
                  type="submit"
                  style={{
                    padding: "11px 18px",
                    borderRadius: "11px",
                    border: "none",
                    background: "var(--accent-indigo)",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "0.88rem",
                    cursor: "pointer",
                  }}
                >
                  + הוסף משימה
                </button>
              </form>
            </section>

            {activeSection === "kanban" && (
              <section className="ref-surface">
                <h2 style={{ margin: "0 0 14px", fontSize: "1.08rem", fontWeight: 600, fontStyle: "normal" }}>
                  לוח משימות (Kanban View)
                </h2>
                <div className="ref-kanban-grid">
                  {STATUSES.map((colStatus) => {
                    const colTasks = tasks.filter((t) => t.status === colStatus);
                    return (
                      <div key={colStatus} className="ref-kanban-col">
                        <div
                          dir="ltr"
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <span className={`ref-col-pill col-pill-${colStatus}`}>
                            <span
                              style={{
                                width: "7px",
                                height: "7px",
                                borderRadius: "999px",
                                background: DOT_TONES[colStatus],
                              }}
                            />
                            {colStatus}
                          </span>
                          <span
                            style={{
                              padding: "2px 9px",
                              borderRadius: "999px",
                              background: "#e2e8f0",
                              color: "#334155",
                              fontSize: "0.78rem",
                              fontWeight: 700,
                            }}
                          >
                            {colTasks.length}
                          </span>
                        </div>

                        {colTasks.map((task, idx) => {
                          const toneClass = PASTEL_TONES[idx % PASTEL_TONES.length];
                          const isSelected = selectedTaskId === task.id;
                          const displayNumber = tasks.findIndex((t) => t.id === task.id) + 1;
                          return (
                            <div
                              key={task.id}
                              className={`ref-task-card ${toneClass} ${isSelected ? "selected" : ""}`}
                              onClick={() => setSelectedTaskId(task.id)}
                              style={{ cursor: "pointer" }}
                            >
                              <div
                                dir="ltr"
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  marginBottom: "8px",
                                  gap: "6px",
                                }}
                              >
                                <span className={`ref-prio-tag prio-${task.priority}`}>
                                  ● {task.priority}
                                </span>
                                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                  <span
                                    style={{
                                      fontSize: "0.75rem",
                                      fontWeight: 700,
                                      color: "var(--text-muted)",
                                    }}
                                  >
                                    #{displayNumber}
                                  </span>
                                  <button
                                    type="button"
                                    title="העבר לסל מחזור"
                                    aria-label="העבר לסל מחזור"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleMoveToTrash(task);
                                    }}
                                    style={{
                                      border: "1px solid rgba(220, 38, 38, 0.2)",
                                      background: "rgba(255, 255, 255, 0.9)",
                                      color: "#dc2626",
                                      borderRadius: "7px",
                                      padding: "2px 6px",
                                      cursor: "pointer",
                                      fontSize: "0.8rem",
                                      lineHeight: 1.2,
                                    }}
                                  >
                                    🗑️
                                  </button>
                                </div>
                              </div>

                              <div
                                style={{
                                  fontWeight: 600,
                                  fontStyle: "normal",
                                  fontSize: "0.95rem",
                                  marginBottom: "4px",
                                }}
                              >
                                {task.title}
                              </div>

                              {task.description && (
                                <p
                                  style={{
                                    margin: "0 0 11px",
                                    fontSize: "0.84rem",
                                    lineHeight: 1.5,
                                    fontStyle: "normal",
                                    color: "var(--text-secondary)",
                                  }}
                                >
                                  {task.description}
                                </p>
                              )}

                              <div
                                dir="ltr"
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  gap: "5px",
                                  paddingTop: "8px",
                                  borderTop: "1px solid rgba(15, 23, 42, 0.06)",
                                }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {STATUSES.filter((s) => s !== task.status).map((nextSt) => (
                                  <button
                                    key={nextSt}
                                    type="button"
                                    className="ref-action-btn"
                                    onClick={() => handleStatusChange(task.id, nextSt)}
                                  >
                                    {nextSt}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {activeSection === "trash" && (
              <section className="ref-surface">
                <h2 style={{ margin: "0 0 12px", fontSize: "1.08rem", fontWeight: 600, fontStyle: "normal" }}>
                  סל מחזור (Trash)
                </h2>
                {visibleTrashedTasks.length === 0 ? (
                  <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.88rem" }}>
                    סל המחזור ריק כרגע.
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {visibleTrashedTasks.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          padding: "12px 16px",
                          borderRadius: "12px",
                          background: "#f8fafc",
                          border: "1px solid var(--border-color)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: "10px",
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: "0.94rem" }}>{item.title}</div>
                          {item.description && (
                            <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                              {item.description}
                            </div>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: "8px" }}>
                          <button
                            type="button"
                            className="ref-action-btn"
                            onClick={() => handleRestoreFromTrash(item)}
                          >
                            שחזר משימה
                          </button>
                          <button
                            type="button"
                            className="ref-action-btn"
                            style={{ color: "#b91c1c", borderColor: "#fecaca" }}
                            onClick={() => handleDeletePermanently(item.id)}
                          >
                            מחק לצמיתות
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {(activeSection === "kanban" || activeSection === "comments") && (
              <section className="ref-surface">
                <h2 style={{ margin: "0 0 12px", fontSize: "1.06rem", fontWeight: 600, fontStyle: "normal" }}>
                  תגובות דינמיות (MongoDB) — {selectedTaskId ? "המשימה המحددة" : "בחר משימה מלוח ה-Kanban"}
                </h2>

                {selectedTaskId ? (
                  <>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                        marginBottom: "14px",
                      }}
                    >
                      {comments.map((c) => (
                        <div
                          key={c.id}
                          style={{
                            padding: "11px 14px",
                            borderRadius: "12px",
                            background: "#f8fafc",
                            border: "1px solid var(--border-color)",
                          }}
                        >
                          <div style={{ display: "flex", gap: "8px", marginBottom: "3px" }}>
                            <strong dir="ltr" style={{ color: "var(--accent-indigo-dark)" }}>
                              @{c.username}
                            </strong>
                            {c.attachments?.length > 0 && (
                              <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                                ({c.attachments.map((a) => a.name).join(", ")})
                              </span>
                            )}
                          </div>
                          <p style={{ margin: 0, fontSize: "0.9rem" }}>{c.comment_text}</p>
                        </div>
                      ))}
                      {comments.length === 0 && (
                        <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.88rem" }}>
                          אין תגובות למשימה זו עדיין.
                        </p>
                      )}
                    </div>

                    <form
                      onSubmit={handleAddComment}
                      style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}
                    >
                      <input
                        className="ref-input"
                        type="text"
                        required
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="כתוב תגובה חדשה..."
                        style={{ flex: 2, minWidth: "200px" }}
                      />
                      <input
                        className="ref-input"
                        dir="ltr"
                        type="text"
                        value={attachmentLabel}
                        onChange={(e) => setAttachmentLabel(e.target.value)}
                        placeholder="Attachment label..."
                        style={{ flex: 1, minWidth: "180px" }}
                      />
                      <button
                        type="submit"
                        style={{
                          padding: "10px 18px",
                          borderRadius: "11px",
                          border: "none",
                          background: "var(--accent-indigo)",
                          color: "#ffffff",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        שלח תגובה
                      </button>
                    </form>
                  </>
                ) : (
                  <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.88rem" }}>
                    לחץ על כרטיס משימה בלוח ה-Kanban כדי לצפות ולהוסיף תגובות.
                  </p>
                )}
              </section>
            )}

            {(activeSection === "kanban" || activeSection === "logs") && (
              <section className="ref-surface">
                <h2 style={{ margin: "0 0 12px", fontSize: "1.06rem", fontWeight: 600, fontStyle: "normal" }}>
                  יומן פעילות ואבטחה בזמן אמת (MongoDB Audit Logs)
                </h2>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {(profileData?.recent_logs || []).map((log) => (
                    <div
                      key={log.id}
                      dir="ltr"
                      style={{
                        padding: "10px 14px",
                        borderRadius: "11px",
                        background: "#f8fafc",
                        border: "1px solid var(--border-color)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: "8px",
                        fontSize: "0.84rem",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <span
                          style={{
                            padding: "2px 9px",
                            borderRadius: "999px",
                            background: "#eef2ff",
                            color: "#4f46e5",
                            fontWeight: 700,
                            fontSize: "0.76rem",
                          }}
                        >
                          {log.action}
                        </span>
                        <span>
                          {log.entity_type}
                        </span>
                      </div>

                      {log.metadata?.os && (
                        <small style={{ color: "var(--text-muted)" }}>
                          {log.metadata.os} · {log.metadata.browser}
                        </small>
                      )}
                    </div>
                  ))}
                  {(profileData?.recent_logs || []).length === 0 && (
                    <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.88rem" }}>
                      אין רשומות ביומן כרגע.
                    </p>
                  )}
                </div>
              </section>
            )}
          </main>
        </div>
      )}
    </div>
  );
}
