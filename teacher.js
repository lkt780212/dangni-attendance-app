const TEACHER_CLASS_DEFAULT = {
  classId: "class-1-1",
  className: "1학년 1반",
  joinCode: "1-1",
  lateCutoffTime: "08:30"
};

const INITIAL_STUDENTS = [
  { id: "s1", number: 1, name: "김민준", pin: "1111" },
  { id: "s2", number: 2, name: "이서연", pin: "2222" },
  { id: "s3", number: 3, name: "박도윤", pin: "3333" },
  { id: "s4", number: 4, name: "최지우", pin: "4444" }
];

const KEYS = {
  CUTOFF: "att_late_cutoff",
  BOUND_STUDENT: "att_bound_student",
  DEVICE_ID: "att_device_id",
  LOGS: "att_logs",
  STUDENTS: "att_students"
};

let currentFilter = "all";

function getTodayStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatTimeHMS(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function getStudents() {
  const raw = localStorage.getItem(KEYS.STUDENTS);
  if (!raw) {
    localStorage.setItem(KEYS.STUDENTS, JSON.stringify(INITIAL_STUDENTS));
    return [...INITIAL_STUDENTS];
  }
  return JSON.parse(raw).sort((a, b) => Number(a.number) - Number(b.number));
}

function saveStudents(list) {
  const sorted = [...list].sort((a, b) => Number(a.number) - Number(b.number));
  localStorage.setItem(KEYS.STUDENTS, JSON.stringify(sorted));
}

function getCutoffTime() {
  return localStorage.getItem(KEYS.CUTOFF) || TEACHER_CLASS_DEFAULT.lateCutoffTime;
}

function setCutoffTime(timeStr) {
  localStorage.setItem(KEYS.CUTOFF, timeStr);
}

function getLogs() {
  return JSON.parse(localStorage.getItem(KEYS.LOGS) || "[]");
}

function saveLogs(logs) {
  localStorage.setItem(KEYS.LOGS, JSON.stringify(logs));
}

function getBoundInfo() {
  return JSON.parse(localStorage.getItem(KEYS.BOUND_STUDENT) || "null");
}

// DOM 요소
const classTitle = document.getElementById("classTitle");
const joinCodeText = document.getElementById("joinCodeText");
const datePicker = document.getElementById("datePicker");
const cutoffInput = document.getElementById("cutoffInput");
const saveCutoffBtn = document.getElementById("saveCutoffBtn");
const teacherMsg = document.getElementById("teacherMsg");

const countTotal = document.getElementById("countTotal");
const countPresent = document.getElementById("countPresent");
const countLate = document.getElementById("countLate");
const countNone = document.getElementById("countNone");
const attendanceTableBody = document.getElementById("attendanceTableBody");
const refreshBtn = document.getElementById("refreshBtn");

const newStudentNumber = document.getElementById("newStudentNumber");
const newStudentName = document.getElementById("newStudentName");
const newStudentPin = document.getElementById("newStudentPin");
const addStudentBtn = document.getElementById("addStudentBtn");
const studentRosterBody = document.getElementById("studentRosterBody");

function renderBadge(status) {
  if (status === "present") return `<span class="badge b-present">출석</span>`;
  if (status === "late") return `<span class="badge b-late">지각</span>`;
  if (status === "manual") return `<span class="badge b-manual">수동체크</span>`;
  return `<span class="badge b-none">미등교</span>`;
}

// 학생 추가 및 저장
addStudentBtn.addEventListener("click", () => {
  const num = Number(newStudentNumber.value);
  const name = newStudentName.value.trim();
  const pin = newStudentPin.value.trim();

  if (!num || num < 1) {
    teacherMsg.textContent = "올바른 학생 번호를 입력해 주세요.";
    return;
  }
  if (!name) {
    teacherMsg.textContent = "학생 이름을 입력해 주세요.";
    return;
  }
  if (!/^\d{4}$/.test(pin)) {
    teacherMsg.textContent = "초기 PIN은 숫자 4자리로 입력해 주세요.";
    return;
  }

  const students = getStudents();
  if (students.some((s) => Number(s.number) === num)) {
    teacherMsg.textContent = `${num}번 학생이 이미 등록되어 있습니다.`;
    return;
  }

  students.push({
    id: "s-" + Date.now(),
    number: num,
    name,
    pin
  });

  saveStudents(students);
  newStudentNumber.value = "";
  newStudentName.value = "";
  newStudentPin.value = "";
  teacherMsg.textContent = `${num}번 ${name} 학생이 명단에 저장되었습니다.`;
  renderDashboard();
});

// 학생 삭제
window.handleDeleteStudent = function (studentId) {
  const students = getStudents();
  const target = students.find((s) => s.id === studentId);
  if (!target) return;

  const updated = students.filter((s) => s.id !== studentId);
  saveStudents(updated);

  const boundInfo = getBoundInfo();
  if (boundInfo && boundInfo.studentId === studentId) {
    localStorage.removeItem(KEYS.BOUND_STUDENT);
  }

  teacherMsg.textContent = `${target.number}번 ${target.name} 학생이 명단에서 삭제되었습니다.`;
  renderDashboard();
};

// 담임 수동 출석 처리
window.handleManualCheck = function (studentId) {
  const selectedDate = datePicker.value || getTodayStr();
  const student = getStudents().find((s) => s.id === studentId);
  if (!student) return;

  const logs = getLogs();
  const existingIdx = logs.findIndex(
    (l) => l.studentId === studentId && l.date === selectedDate
  );

  const now = new Date();
  const checkedTime = formatTimeHMS(now);
  const cutoff = getCutoffTime();

  const newLog = {
    logId: "log-" + Date.now(),
    classId: TEACHER_CLASS_DEFAULT.classId,
    studentId: student.id,
    studentNumber: student.number,
    studentName: student.name,
    date: selectedDate,
    checkedTime,
    checkedAtIso: now.toISOString(),
    status: "manual",
    appliedCutoffTime: cutoff,
    checkedByDeviceId: "teacher-manual"
  };

  if (existingIdx >= 0) {
    logs[existingIdx] = newLog;
  } else {
    logs.push(newLog);
  }

  saveLogs(logs);
  teacherMsg.textContent = `${student.number}번 ${student.name} 학생을 ${checkedTime}에 수동 체크했습니다.`;
  renderDashboard();
};

// 등록된 기기 초기화
window.handleResetDevice = function (studentId) {
  const student = getStudents().find((s) => s.id === studentId);
  const boundInfo = getBoundInfo();

  if (boundInfo && boundInfo.studentId === studentId) {
    localStorage.removeItem(KEYS.BOUND_STUDENT);
  }
  teacherMsg.textContent = `${student ? `${student.number}번 ${student.name}` : "학생"}의 기기 등록이 초기화되었습니다.`;
  renderDashboard();
};

function renderRosterTable(students) {
  studentRosterBody.innerHTML = students
    .map(
      (st) => `
      <tr>
        <td>${st.number}번</td>
        <td><strong>${st.name}</strong></td>
        <td><span class="device-tag">${st.pin}</span></td>
        <td>
          <button class="btn-delete" onclick="handleDeleteStudent('${st.id}')">삭제</button>
        </td>
      </tr>
    `
    )
    .join("");
}

function renderDashboard() {
  const selectedDate = datePicker.value || getTodayStr();
  const cutoff = getCutoffTime();
  cutoffInput.value = cutoff;

  const students = getStudents();
  renderRosterTable(students);

  const logsForDate = getLogs().filter((l) => l.date === selectedDate);
  const boundInfo = getBoundInfo();

  const rowsData = students.map((st) => {
    const log = logsForDate.find((l) => l.studentId === st.id);
    const isBoundHere = boundInfo && boundInfo.studentId === st.id;
    return {
      student: st,
      status: log ? log.status : "none",
      checkedTime: log ? log.checkedTime : "-",
      appliedCutoffTime: log ? log.appliedCutoffTime : cutoff,
      deviceLabel: isBoundHere ? boundInfo.deviceId : "미등록"
    };
  });

  const presentCnt = rowsData.filter((r) => r.status === "present" || r.status === "manual").length;
  const lateCnt = rowsData.filter((r) => r.status === "late").length;
  const noneCnt = rowsData.filter((r) => r.status === "none").length;

  countTotal.textContent = `${rowsData.length}명`;
  countPresent.textContent = `${presentCnt}명`;
  countLate.textContent = `${lateCnt}명`;
  countNone.textContent = `${noneCnt}명`;

  const filteredRows = rowsData.filter((r) => {
    if (currentFilter === "all") return true;
    return r.status === currentFilter;
  });

  attendanceTableBody.innerHTML = filteredRows
    .map((r) => {
      const hasChecked = r.status !== "none";
      const isBound = r.deviceLabel !== "미등록";
      return `
        <tr>
          <td>${r.student.number}번</td>
          <td><strong>${r.student.name}</strong></td>
          <td>${renderBadge(r.status)}</td>
          <td><strong>${r.checkedTime}</strong></td>
          <td>${r.appliedCutoffTime}</td>
          <td><span class="device-tag">${r.deviceLabel}</span></td>
          <td>
            <button
              class="btn-manual"
              ${hasChecked ? "disabled" : ""}
              onclick="handleManualCheck('${r.student.id}')"
            >
              수동 출석
            </button>
            <button
              class="btn-reset-dev"
              ${!isBound ? "disabled" : ""}
              onclick="handleResetDevice('${r.student.id}')"
            >
              기기 초기화
            </button>
          </td>
        </tr>
      `;
    })
    .join("");
}

saveCutoffBtn.addEventListener("click", () => {
  if (!cutoffInput.value) return;
  setCutoffTime(cutoffInput.value);
  teacherMsg.textContent = `지각 기준 시각이 ${cutoffInput.value}으로 저장되었습니다.`;
  renderDashboard();
});

datePicker.addEventListener("change", renderDashboard);
refreshBtn.addEventListener("click", renderDashboard);

document.querySelectorAll(".btn-filter[data-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".btn-filter[data-filter]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    renderDashboard();
  });
});

window.addEventListener("storage", (e) => {
  if (Object.values(KEYS).includes(e.key)) {
    renderDashboard();
  }
});

(function initTeacher() {
  classTitle.textContent = `${TEACHER_CLASS_DEFAULT.className} 출석 현황판`;
  joinCodeText.textContent = TEACHER_CLASS_DEFAULT.joinCode;
  datePicker.value = getTodayStr();
  cutoffInput.value = getCutoffTime();
  renderDashboard();
})();