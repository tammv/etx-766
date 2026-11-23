// Date & SLA Helper for 766 business rules and cutoff checks

function isAfterCutoffTime(dateInput, cutoffHour = 15) {
  const targetDate = dateInput ? new Date(dateInput) : new Date();
  const currentHour = targetDate.getHours();
  const currentMinute = targetDate.getMinutes();
  if (currentHour > cutoffHour) {
    return true;
  }
  return currentHour === cutoffHour && currentMinute > 0;
}

function isWeekend(date) {
  const day = date.getDay();
  return day === 0 || day === 6;
}

function addWorkingDays(startDate, daysCount) {
  const result = new Date(startDate);
  let added = 0;
  while (added < daysCount) {
    result.setDate(result.getDate() + 1);
    if (!isWeekend(result)) {
      added += 1;
    }
  }
  return result;
}

function calculateRemainingHours(dueDateInput) {
  if (!dueDateInput) {
    return null;
  }
  const now = new Date();
  const due = new Date(dueDateInput);
  const diffMs = due.getTime() - now.getTime();
  return Math.round(diffMs / (1000 * 60 * 60));
}

function formatDisplayDate(date) {
  if (!date) {
    return "";
  }
  const d = new Date(date);
  const pad = (num) => String(num).padStart(2, "0");
  const day = pad(d.getDate());
  const month = pad(d.getMonth() + 1);
  const year = d.getFullYear();
  const hours = pad(d.getHours());
  const mins = pad(d.getMinutes());
  return `${day}/${month}/${year} ${hours}:${mins}`;
}

if (typeof window !== "undefined") {
  window.DateHelper = {
    isAfterCutoffTime,
    isWeekend,
    addWorkingDays,
    calculateRemainingHours,
    formatDisplayDate,
  };
}
