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
  CLASS_ID,
  DEFAULT_CLASS_DOC,
  INITIAL_STUDENTS
} from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const classRef = doc(db, "classes", CLASS_ID);
const studentsCol = collection(db, "students");
const logsCol = collection(db, "attendanceLogs");

let currentFilter = "all";
let classData = { ...DEFAULT_CLASS_DOC };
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

// 최초 실행 시 반 문서 및 기본 학생 명단이 없으면 생성
async function ensureInitialSeed() {
  const classSnap = await getDoc(classRef);
  if (!classSnap.exists()) {
    await setDoc(classRef, DEFAULT_CLASS_DOC);
  }

  for (const st of INITIAL_STUDENTS) {
    const sRef = doc(db, "students", st.id);
    const sSnap = await getDoc(sRef);
    if (!sSnap.exists()) {
      await setDoc(sRef, { ...st, classId: CLASS_ID });
    }
  }
}

// 학생 추가 및 저장
addStudentBtn.addEventListener("click", async () => {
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
  if (studentsList.some((s) => Number(s.number) === num)) {
    teacherMsg.textContent = `${num}번 학생이 이미 등록되어 있습니다.`;
    return;
  }

  const studentId = `s-${Date.now()}`;
  await setDoc(doc(db, "students", studentId), {
    id: studentId,
    classId: CLASS_ID,
    number: num,
    name,
    pin,
    deviceId: ""
  });

  newStudentNumber.value = "";
  newStudentName.value = "";
  newStudentPin.value = "";
  teacherMsg.textContent = `${num}번 ${name} 학생이 Firestore 명단에 저장되었습니다.`;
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

  const now = new Date();
  const checkedTime = formatTimeHMS(now);
  const cutoff = classData.lateCutoffTime || DEFAULT_CLASS_DOC.lateCutoffTime;
  const logDocId = `${CLASS_ID}_${selectedDate}_${student.id}`;

  await setDoc(doc(db, "attendanceLogs", logDocId), {
    logId: logDocId,
    classId: CLASS_ID,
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

// 등록된 기기 초기화
window.handleResetDevice = async function (studentId) {
  const student = studentsList.find((s) => s.id === studentId);
  await updateDoc(doc(db, "students", studentId), { deviceId: "" });
  teacherMsg.textContent = `${student ? `${student.number}번 ${student.name}` : "학생"}의 기기 등록이 초기화되었습니다.`;
};

function renderRosterTable() {
  studentRosterBody.innerHTML = studentsList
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
  classTitle.textContent = `${classData.className || DEFAULT_CLASS_DOC.className} 출석 현황판`;
  joinCodeText.textContent = classData.joinCode || DEFAULT_CLASS_DOC.joinCode;
  if (document.activeElement !== cutoffInput) {
    cutoffInput.value = classData.lateCutoffTime || DEFAULT_CLASS_DOC.lateCutoffTime;
  }

  renderRosterTable();

  const cutoff = classData.lateCutoffTime || DEFAULT_CLASS_DOC.lateCutoffTime;

  const rowsData = studentsList.map((st) => {
    const log = logsForSelectedDate.find((l) => l.studentId === st.id);
    return {
      student: st,
      status: log ? log.status : "none",
      checkedTime: log ? log.checkedTime : "-",
      appliedCutoffTime: log ? log.appliedCutoffTime : cutoff,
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

function subscribeLogsForDate(selectedDate) {
  if (unsubscribeLogs) unsubscribeLogs();
  const q = query(
    logsCol,
    where("classId", "==", CLASS_ID),
    where("date", "==", selectedDate)
  );
  unsubscribeLogs = onSnapshot(q, (snap) => {
    logsForSelectedDate = snap.docs.map((d) => d.data());
    renderDashboard();
  });
}

saveCutoffBtn.addEventListener("click", async () => {
  if (!cutoffInput.value) return;
  await updateDoc(classRef, { lateCutoffTime: cutoffInput.value });
  teacherMsg.textContent = `지각 기준 시각이 ${cutoffInput.value}으로 Firestore에 저장되었습니다.`;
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

  onSnapshot(classRef, (snap) => {
    if (snap.exists()) {
      classData = { ...DEFAULT_CLASS_DOC, ...snap.data() };
      renderDashboard();
    }
  });

  const sq = query(studentsCol, where("classId", "==", CLASS_ID));
  onSnapshot(sq, (snap) => {
    studentsList = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => Number(a.number) - Number(b.number));
    renderDashboard();
  });

  subscribeLogsForDate(today);
})();
