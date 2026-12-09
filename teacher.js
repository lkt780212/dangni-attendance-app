import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  firebaseConfig,
  DEFAULT_CLASSES,
  INITIAL_STUDENTS
} from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const classesCol = collection(db, "classes");
const studentsCol = collection(db, "students");
const logsCol = collection(db, "attendanceLogs");

let selectedScope = "ALL"; // "ALL" 또는 특정 classId
let currentFilter = "all";
let classesList = [...DEFAULT_CLASSES];
let studentsList = [];
let logsForSelectedDate = [];
let unsubscribeLogs = null;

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

// DOM 요소
const classTitle = document.getElementById("classTitle");
const joinCodeText = document.getElementById("joinCodeText");
const classSelect = document.getElementById("classSelect");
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

const newGradeInput = document.getElementById("newGradeInput");
const newClassNumInput = document.getElementById("newClassNumInput");
const newJoinCodeInput = document.getElementById("newJoinCodeInput");
const addClassBtn = document.getElementById("addClassBtn");

const rosterClassSelect = document.getElementById("rosterClassSelect");
const newStudentNumber = document.getElementById("newStudentNumber");
const newStudentName = document.getElementById("newStudentName");
const newStudentPin = document.getElementById("newStudentPin");
const addStudentBtn = document.getElementById("addStudentBtn");
const studentRosterBody = document.getElementById("studentRosterBody");

function getClassById(classId) {
  return classesList.find((c) => c.classId === classId || c.id === classId) || null;
}

function renderBadge(status) {
  if (status === "present") return `<span class="badge b-present">출석</span>`;
  if (status === "late") return `<span class="badge b-late">지각</span>`;
  if (status === "manual") return `<span class="badge b-manual">수동체크</span>`;
  return `<span class="badge b-none">미등교</span>`;
}

// 최초 실행 시 기본 반 및 기본 학생 명단이 없으면 생성
async function ensureInitialSeed() {
  for (const cls of DEFAULT_CLASSES) {
    const cRef = doc(db, "classes", cls.classId);
    const cSnap = await getDoc(cRef);
    if (!cSnap.exists()) {
      await setDoc(cRef, cls);
    }
  }

  for (const st of INITIAL_STUDENTS) {
    const sRef = doc(db, "students", st.id);
    const sSnap = await getDoc(sRef);
    if (!sSnap.exists()) {
      await setDoc(sRef, st);
    }
  }
}

// 새 반 추가
addClassBtn.addEventListener("click", async () => {
  const grade = Number(newGradeInput.value);
  const classNum = Number(newClassNumInput.value);
  const joinCode = newJoinCodeInput.value.trim();

  if (!grade || grade < 1 || !classNum || classNum < 1) {
    teacherMsg.textContent = "학년과 반 번호를 올바르게 입력해 주세요.";
    return;
  }
  if (!joinCode) {
    teacherMsg.textContent = "학생이 입력할 반 코드(예: 1-3)를 입력해 주세요.";
    return;
  }
  if (classesList.some((c) => String(c.joinCode).trim() === joinCode)) {
    teacherMsg.textContent = `이미 사용 중인 반 코드(${joinCode})입니다.`;
    return;
  }

  const classId = `class-${grade}-${classNum}`;
  const className = `${grade}학년 ${classNum}반`;
  await setDoc(doc(db, "classes", classId), {
    classId,
    grade,
    classNum,
    className,
    joinCode,
    lateCutoffTime: cutoffInput.value || "08:30"
  });

  newGradeInput.value = "";
  newClassNumInput.value = "";
  newJoinCodeInput.value = "";
  selectedScope = classId;
  rosterClassSelect.value = classId;
  subscribeLogsForDate(datePicker.value || getTodayStr());
  teacherMsg.textContent = `${className}(코드: ${joinCode})이 추가되었습니다.`;
});

// 학생 추가 및 저장
addStudentBtn.addEventListener("click", async () => {
  const targetClassId = rosterClassSelect.value || (classesList[0] && classesList[0].classId);
  const num = Number(newStudentNumber.value);
  const name = newStudentName.value.trim();
  const pin = newStudentPin.value.trim();

  if (!targetClassId) {
    teacherMsg.textContent = "학생을 배정할 반을 선택해 주세요.";
    return;
  }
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
  if (studentsList.some((s) => s.classId === targetClassId && Number(s.number) === num)) {
    teacherMsg.textContent = `해당 반에 ${num}번 학생이 이미 등록되어 있습니다.`;
    return;
  }

  const studentId = `s-${Date.now()}`;
  await setDoc(doc(db, "students", studentId), {
    id: studentId,
    classId: targetClassId,
    number: num,
    name,
    pin,
    deviceId: ""
  });

  newStudentNumber.value = "";
  newStudentName.value = "";
  newStudentPin.value = "";
  const cls = getClassById(targetClassId);
  teacherMsg.textContent = `${cls ? cls.className : ""} ${num}번 ${name} 학생이 명단에 저장되었습니다.`;
});

// 학생 삭제
window.handleDeleteStudent = async function (studentId) {
  const target = studentsList.find((s) => s.id === studentId);
  if (!target) return;

  await deleteDoc(doc(db, "students", studentId));
  teacherMsg.textContent = `${target.number}번 ${target.name} 학생이 명단에서 삭제되었습니다.`;
};

// 담임 수동 출석 처리
window.handleManualCheck = async function (studentId) {
  const selectedDate = datePicker.value || getTodayStr();
  const student = studentsList.find((s) => s.id === studentId);
  if (!student) return;

  const cls = getClassById(student.classId);
  const now = new Date();
  const checkedTime = formatTimeHMS(now);
  const cutoff = (cls && cls.lateCutoffTime) || "08:30";
  const logDocId = `${student.classId}_${selectedDate}_${student.id}`;

  await setDoc(doc(db, "attendanceLogs", logDocId), {
    logId: logDocId,
    classId: student.classId,
    studentId: student.id,
    studentNumber: student.number,
    studentName: student.name,
    date: selectedDate,
    checkedTime,
    checkedAtIso: now.toISOString(),
    status: "manual",
    appliedCutoffTime: cutoff,
    checkedByDeviceId: "teacher-manual"
  });

  teacherMsg.textContent = `${student.number}번 ${student.name} 학생을 ${checkedTime}에 수동 체크했습니다.`;
};

// 출석 상태 '미등교'로 초기화
window.handleResetAttendanceStatus = async function (studentId) {
  const selectedDate = datePicker.value || getTodayStr();
  const student = studentsList.find((s) => s.id === studentId);
  if (!student) return;

  const logDocId = `${student.classId}_${selectedDate}_${student.id}`;
  await deleteDoc(doc(db, "attendanceLogs", logDocId)).catch(() => {});
  teacherMsg.textContent = `${student.number}번 ${student.name} 학생의 출석 상태가 '미등교'로 초기화되었습니다.`;
};

// 등록된 기기 초기화
window.handleResetDevice = async function (studentId) {
  const student = studentsList.find((s) => s.id === studentId);
  await updateDoc(doc(db, "students", studentId), { deviceId: "" });
  teacherMsg.textContent = `${student ? `${student.number}번 ${student.name}` : "학생"}의 기기 등록이 초기화되었습니다.`;
};

function renderClassSelectors() {
  const sortedClasses = [...classesList].sort(
    (a, b) => Number(a.grade || 0) - Number(b.grade || 0) || Number(a.classNum || 0) - Number(b.classNum || 0)
  );

  classSelect.innerHTML = `<option value="ALL">전체 학년 (모든 반)</option>`;
  sortedClasses.forEach((cls) => {
    const opt = document.createElement("option");
    opt.value = cls.classId;
    opt.textContent = `${cls.className} (코드: ${cls.joinCode})`;
    if (cls.classId === selectedScope) opt.selected = true;
    classSelect.appendChild(opt);
  });

  const prevRosterClass = rosterClassSelect.value;
  rosterClassSelect.innerHTML = "";
  sortedClasses.forEach((cls) => {
    const opt = document.createElement("option");
    opt.value = cls.classId;
    opt.textContent = `${cls.className} (${cls.joinCode})`;
    rosterClassSelect.appendChild(opt);
  });

  if (prevRosterClass && sortedClasses.some((c) => c.classId === prevRosterClass)) {
    rosterClassSelect.value = prevRosterClass;
  } else if (selectedScope !== "ALL") {
    rosterClassSelect.value = selectedScope;
  }
}

function getScopedStudents() {
  const filtered =
    selectedScope === "ALL"
      ? [...studentsList]
      : studentsList.filter((s) => s.classId === selectedScope);

  return filtered.sort((a, b) => {
    const clsA = getClassById(a.classId);
    const clsB = getClassById(b.classId);
    const gDiff = Number(clsA?.grade || 99) - Number(clsB?.grade || 99);
    if (gDiff !== 0) return gDiff;
    const cDiff = Number(clsA?.classNum || 99) - Number(clsB?.classNum || 99);
    if (cDiff !== 0) return cDiff;
    return Number(a.number) - Number(b.number);
  });
}

function renderRosterTable() {
  const scopedStudents = getScopedStudents();
  studentRosterBody.innerHTML = scopedStudents
    .map((st) => {
      const cls = getClassById(st.classId);
      return `
        <tr>
          <td>${cls ? cls.className : st.classId}</td>
          <td>${st.number}번</td>
          <td><strong>${st.name}</strong></td>
          <td><span class="device-tag">${st.pin}</span></td>
          <td>
            <button class="btn-delete" onclick="handleDeleteStudent('${st.id}')">삭제</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderDashboard() {
  renderClassSelectors();

  const currentCls = selectedScope === "ALL" ? null : getClassById(selectedScope);
  if (currentCls) {
    classTitle.textContent = `${currentCls.className} 출석 현황판`;
    joinCodeText.textContent = currentCls.joinCode;
    saveCutoffBtn.disabled = false;
    if (document.activeElement !== cutoffInput) {
      cutoffInput.value = currentCls.lateCutoffTime || "08:30";
    }
  } else {
    classTitle.textContent = "전체 학년 출석 현황판";
    joinCodeText.textContent = "전체 반";
    saveCutoffBtn.disabled = true;
    if (document.activeElement !== cutoffInput) {
      cutoffInput.value = "08:30";
    }
  }

  renderRosterTable();

  const scopedStudents = getScopedStudents();

  const rowsData = scopedStudents.map((st) => {
    const cls = getClassById(st.classId);
    const defaultCutoff = (cls && cls.lateCutoffTime) || "08:30";
    const log = logsForSelectedDate.find((l) => l.studentId === st.id);
    return {
      student: st,
      classLabel: cls ? cls.className : st.classId,
      status: log ? log.status : "none",
      checkedTime: log ? log.checkedTime : "-",
      appliedCutoffTime: log ? log.appliedCutoffTime : defaultCutoff,
      deviceLabel: st.deviceId ? st.deviceId : "미등록"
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
          <td>${r.classLabel}</td>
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
              class="btn-uncheck"
              ${!hasChecked ? "disabled" : ""}
              onclick="handleResetAttendanceStatus('${r.student.id}')"
            >
              미등교 초기화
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

function subscribeLogsForDate(selectedDate) {
  if (unsubscribeLogs) unsubscribeLogs();

  const q =
    selectedScope === "ALL"
      ? query(logsCol, where("date", "==", selectedDate))
      : query(
          logsCol,
          where("classId", "==", selectedScope),
          where("date", "==", selectedDate)
        );

  unsubscribeLogs = onSnapshot(q, (snap) => {
    logsForSelectedDate = snap.docs.map((d) => d.data());
    renderDashboard();
  });
}

classSelect.addEventListener("change", () => {
  selectedScope = classSelect.value;
  if (selectedScope !== "ALL") {
    rosterClassSelect.value = selectedScope;
  }
  subscribeLogsForDate(datePicker.value || getTodayStr());
  renderDashboard();
});

saveCutoffBtn.addEventListener("click", async () => {
  if (selectedScope === "ALL" || !cutoffInput.value) {
    teacherMsg.textContent = "특정 반을 선택한 뒤 지각 기준 시각을 저장해 주세요.";
    return;
  }
  const cls = getClassById(selectedScope);
  await updateDoc(doc(db, "classes", selectedScope), { lateCutoffTime: cutoffInput.value });
  teacherMsg.textContent = `${cls ? cls.className : ""} 지각 기준 시각이 ${cutoffInput.value}으로 저장되었습니다.`;
});

datePicker.addEventListener("change", () => {
  subscribeLogsForDate(datePicker.value || getTodayStr());
});

refreshBtn.addEventListener("click", renderDashboard);

document.querySelectorAll(".btn-filter[data-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".btn-filter[data-filter]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    renderDashboard();
  });
});

(async function initTeacher() {
  const today = getTodayStr();
  datePicker.value = today;
  await ensureInitialSeed();

  onSnapshot(classesCol, (cSnap) => {
    if (!cSnap.empty) {
      classesList = cSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderDashboard();
    }
  });

  onSnapshot(studentsCol, (sSnap) => {
    studentsList = sSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => Number(a.number) - Number(b.number));
    renderDashboard();
  });

  subscribeLogsForDate(today);
})();
