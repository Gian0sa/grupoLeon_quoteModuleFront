const parseSafeDate = (dateInput) => {
    if (!dateInput) return null;
    if (dateInput instanceof Date) return Number.isNaN(dateInput.getTime()) ? null : dateInput;
    if (typeof dateInput === "number") {
        const d = new Date(dateInput);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const str = String(dateInput).trim();
    if (!str) return null;
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(str) ? str.replace(" ", "T") : str;
    const parsed = new Date(normalized);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const formatDateTime = (dateString) => {
    const date = parseSafeDate(dateString);
    if (!date) return "N/A";
    return date.toLocaleString("es-PE", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
};

export const formatDate = (dateString) => {
    const date = parseSafeDate(dateString);
    if (!date) return "N/A";
    return date.toLocaleDateString("es-PE", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    });
};

export const formatTime = (dateString) => {
    const date = parseSafeDate(dateString);
    if (!date) return "N/A";
    return date.toLocaleTimeString("es-PE", {
        hour: "2-digit",
        minute: "2-digit",
    });
};

export const calculateDurationSeconds = (checkIn, checkOut) => {
    const inDate = parseSafeDate(checkIn);
    const outDate = parseSafeDate(checkOut);
    if (!inDate || !outDate) return null;
    return Math.max(0, Math.round((outDate.getTime() - inDate.getTime()) / 1000));
};

export const formatDurationCompact = (seconds) => {
    if (seconds === null || seconds === undefined || !Number.isFinite(Number(seconds))) return "N/A";
    const total = Math.max(0, Math.round(Number(seconds)));
    if (total < 60) return `${total}s`;
    if (total < 3600) {
        const minutes = Math.floor(total / 60);
        const secs = total % 60;
        return secs === 0 ? `${minutes}m` : `${minutes}m ${secs}s`;
    }
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return `${hours}h ${minutes}m`;
};

export const formatLiveTimer = (seconds) => {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return hours > 0
        ? `${pad(hours)}:${pad(minutes)}:${pad(secs)}`
        : `${pad(minutes)}:${pad(secs)}`;
};

export const calculateDuration = (checkIn, checkOut) => {
    const seconds = calculateDurationSeconds(checkIn, checkOut);
    if (seconds === null) return "N/A";
    if (seconds < 3600) return formatDurationCompact(seconds);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `${hours}h ${minutes}m`;
};

export const normalizeToLocalMidnight = (dateString) => {
    const date = new Date(dateString);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
};