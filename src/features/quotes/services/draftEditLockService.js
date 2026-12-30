import { socket } from "../../../shared/lib/socket";
import { axiosInstance } from "../../../shared/lib/axiosInstance";
import { resolveUserProfileTitle, isPublicOrUnauthenticatedContext } from "./quoteLockService";

const SESSION_ID_STORAGE_KEY = "grupoLeon_draft_edit_session_id";
const DRAFT_LOCK_TTL_MS = 3 * 60 * 1000;

let activeDraftLocksMap = {};
let socketListenersBound = false;

export function getTabEditSessionId() {
  try {
    let existing = sessionStorage.getItem(SESSION_ID_STORAGE_KEY);
    if (!existing) {
      existing = `edit-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(SESSION_ID_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return `edit-mem-${Date.now()}`;
  }
}

export function buildDraftAliasKeys(rawKey) {
  const idStr = String(rawKey || "").trim();
  if (!idStr) return [];
  const keys = new Set([idStr]);
  if (/^COT-/i.test(idStr)) {
    const numPart = idStr.replace(/^COT-(?:WEB-)?0*/i, "");
    if (numPart && /^\d+$/.test(numPart)) {
      keys.add(numPart);
      keys.add(`COT-${numPart.padStart(6, "0")}`);
      keys.add(`COT-WEB-${numPart.padStart(6, "0")}`);
    }
  } else if (/^\d+$/.test(idStr)) {
    keys.add(`COT-${idStr.padStart(6, "0")}`);
    keys.add(`COT-WEB-${idStr.padStart(6, "0")}`);
  }
  return Array.from(keys);
}

function purgeExpiredDraftLocks() {
  const now = Date.now();
  let changed = false;
  const next = {};
  for (const [key, info] of Object.entries(activeDraftLocksMap)) {
    if (!info) {
      changed = true;
      continue;
    }
    const expiresAt = Number(info.expiresAt || 0);
    if (expiresAt > 0 && now > expiresAt + 30_000) {
      changed = true;
      continue;
    }
    next[key] = info;
  }
  if (changed) {
    activeDraftLocksMap = next;
  }
  return activeDraftLocksMap;
}

function notifyDraftLocksChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("draftEditLocksUpdated"));
  }
}

function applyIncomingDraftLock(data) {
  if (!data || (!data.quoteId && !data.docNumber)) return;
  const keys = Array.from(
    new Set([
      ...buildDraftAliasKeys(data.quoteId),
      ...buildDraftAliasKeys(data.docNumber),
    ])
  );
  if (keys.length === 0) return;
  const lockEntry = {
    ...data,
    expiresAt: data.expiresAt || (Date.now() + DRAFT_LOCK_TTL_MS),
    lockType: "DRAFT_EDITING",
  };
  for (const k of keys) {
    activeDraftLocksMap[k] = lockEntry;
  }
  notifyDraftLocksChanged();
}

function removeIncomingDraftLock(data) {
  if (!data || (!data.quoteId && !data.docNumber)) return;
  const keys = Array.from(
    new Set([
      ...buildDraftAliasKeys(data.quoteId),
      ...buildDraftAliasKeys(data.docNumber),
    ])
  );
  let removed = false;
  for (const k of keys) {
    if (activeDraftLocksMap[k]) {
      delete activeDraftLocksMap[k];
      removed = true;
    }
  }
  if (removed) {
    notifyDraftLocksChanged();
  }
}

export function bindDraftEditLockSocketListeners() {
  if (socketListenersBound || !socket) return;
  socketListenersBound = true;

  socket.on("quote:draft:locks:sync", (locksObj) => {
    if (locksObj && typeof locksObj === "object") {
      activeDraftLocksMap = { ...locksObj };
      purgeExpiredDraftLocks();
      notifyDraftLocksChanged();
    }
  });

  socket.on("quote:draft:lock", (data) => {
    applyIncomingDraftLock(data);
  });

  socket.on("quote:draft:unlock", (data) => {
    removeIncomingDraftLock(data);
  });

  socket.on("quote:draft:lock:denied", (detail) => {
    if (detail?.lockInfo) {
      applyIncomingDraftLock(detail.lockInfo);
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("draftEditLockDenied", { detail }));
    }
  });

  socket.on("quote:draft:revoked", (detail) => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("draftEditLockRevoked", { detail }));
    }
  });
}

// Auto-bind on module load
bindDraftEditLockSocketListeners();

export async function syncDraftEditLocksFromRest() {
  bindDraftEditLockSocketListeners();
  if (typeof window === "undefined" || !localStorage.getItem("userId") || isPublicOrUnauthenticatedContext()) {
    return;
  }
  try {
    const res = await axiosInstance.get("/quoteModule/quotes/active-locks");
    if (res?.data?.draftLocks && typeof res.data.draftLocks === "object") {
      activeDraftLocksMap = { ...res.data.draftLocks };
      purgeExpiredDraftLocks();
      notifyDraftLocksChanged();
    }
  } catch {
    // Non-blocking
  }
  return getActiveDraftEditLocks();
}

export function getActiveDraftEditLocks() {
  return { ...purgeExpiredDraftLocks() };
}

export function checkDraftEditLock(quoteIdOrDocNumber, currentUserId = null, currentUsername = null) {
  if (!quoteIdOrDocNumber) {
    return {
      isLockedByOther: false,
      isLockedByOtherTab: false,
      isOwnSessionLock: false,
      hasActiveLock: false,
      lockInfo: null,
    };
  }
  const locks = purgeExpiredDraftLocks();
  const keys = buildDraftAliasKeys(quoteIdOrDocNumber);
  const lockInfo = keys.map((k) => locks[k]).find(Boolean) || null;
  if (!lockInfo) {
    return {
      isLockedByOther: false,
      isLockedByOtherTab: false,
      isOwnSessionLock: false,
      hasActiveLock: false,
      lockInfo: null,
    };
  }

  const mySessionId = getTabEditSessionId();
  const isOwnSession = Boolean(lockInfo.editSessionId && lockInfo.editSessionId === mySessionId);
  if (isOwnSession) {
    return {
      isLockedByOther: false,
      isLockedByOtherTab: false,
      isOwnSessionLock: true,
      hasActiveLock: true,
      lockInfo,
    };
  }

  const lockUid = lockInfo.lockedByUserId != null ? String(lockInfo.lockedByUserId) : null;
  const curUid = currentUserId != null ? String(currentUserId) : null;
  const sameById = Boolean(lockUid && curUid && lockUid === curUid);
  const sameByName = Boolean(
    currentUsername &&
    lockInfo.lockedByUsername &&
    String(currentUsername).toLowerCase().trim() === String(lockInfo.lockedByUsername).toLowerCase().trim()
  );
  const isSameUser = sameById || sameByName;

  return {
    isLockedByOther: !isSameUser,
    isLockedByOtherTab: isSameUser,
    isOwnSessionLock: false,
    hasActiveLock: true,
    lockInfo,
  };
}

export function acquireDraftEditLock({ quoteId, docNumber = null, user = {}, allowSameUserTakeover = false } = {}) {
  if (!quoteId && !docNumber) return;
  bindDraftEditLockSocketListeners();
  const editSessionId = getTabEditSessionId();
  const profile = resolveUserProfileTitle(user.role, user.endpoints, user.username, user.salesEmployeeCode);
  const payload = {
    quoteId: String(quoteId || docNumber).trim(),
    docNumber: docNumber || null,
    editSessionId,
    lockedByUserId: user.id ?? user.userId ?? null,
    lockedByUsername: user.username || "Usuario",
    lockedByProfile: profile,
    allowSameUserTakeover: Boolean(allowSameUserTakeover),
  };
  if (socket && socket.connected) {
    socket.emit("quote:draft:lock", payload);
  }
}

export function startDraftEditLockHeartbeat(params = {}, intervalMs = 60_000) {
  acquireDraftEditLock(params);
  const timerId = setInterval(() => {
    acquireDraftEditLock(params);
  }, intervalMs);
  return () => clearInterval(timerId);
}

export function releaseDraftEditLock({ quoteId, docNumber = null } = {}) {
  if (!quoteId && !docNumber) return;
  const editSessionId = getTabEditSessionId();
  const payload = {
    quoteId: String(quoteId || docNumber).trim(),
    docNumber: docNumber || null,
    editSessionId,
  };
  removeIncomingDraftLock(payload);
  if (socket && socket.connected) {
    socket.emit("quote:draft:unlock", payload);
  }
}

export function takeoverDraftEditLock({ quoteId, docNumber = null, user = {} } = {}) {
  if (!quoteId && !docNumber) return;
  bindDraftEditLockSocketListeners();
  const editSessionId = getTabEditSessionId();
  const profile = resolveUserProfileTitle(user.role, user.endpoints, user.username, user.salesEmployeeCode);
  const payload = {
    quoteId: String(quoteId || docNumber).trim(),
    docNumber: docNumber || null,
    editSessionId,
    lockedByUserId: user.id ?? user.userId ?? null,
    lockedByUsername: user.username || "Administrador",
    lockedByProfile: profile,
  };
  applyIncomingDraftLock(payload);
  if (socket && socket.connected) {
    socket.emit("quote:draft:takeover", payload);
  }
}
