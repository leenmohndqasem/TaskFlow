import axios from "axios";

const api = axios.create({
  baseURL: "http://127.0.0.1:8000/api/v1",
  headers: {
    "Content-Type": "application/json",
  },
});

export function collectClientMetadata() {
  const ua = navigator.userAgent || "";
  let os = "Unknown OS";
  if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS|Macintosh/i.test(ua)) os = "macOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Unknown Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR|Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";

  return {
    os,
    browser,
    user_agent: ua,
    language: navigator.language || "he",
    screen_resolution: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    captured_at: new Date().toISOString(),
  };
}

export async function registerUser(payload) {
  const { data } = await api.post("/auth/register/", payload);
  return data;
}

export async function fetchUserProfile(username) {
  const { data } = await api.get(`/users/${encodeURIComponent(username)}/profile/`);
  return data;
}

export async function fetchTasks() {
  const { data } = await api.get("/tasks/");
  return data;
}

export async function createTask(payload) {
  const { data } = await api.post("/tasks/", payload);
  return data;
}

export async function updateTaskStatus(taskId, payload) {
  const { data } = await api.patch(`/tasks/${taskId}/status/`, payload);
  return data;
}

export async function fetchTaskComments(taskId) {
  const { data } = await api.get(`/tasks/${taskId}/comments/`);
  return data;
}

export async function addTaskComment(taskId, payload) {
  const { data } = await api.post(`/tasks/${taskId}/comments/`, payload);
  return data;
}

export default api;
