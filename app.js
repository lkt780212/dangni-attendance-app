import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  doc,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  firebaseConfig,
  SCHOOL_GEO,
  DEFAULT_CLASSES
} from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const classesCol = collection(db, "classes");
const studentsCol = collection(db, "students");
const logsCol = collection(db, "attendanceLogs");

const STORAGE_KEYS = {
  DEVICE_ID: "att_device_id",
  BOUND_STUDENT_ID: "att_bound_student_id"
};

let classesList = [...DEFAULT_CLASSES];
let studentsList = [];
let todayLogDoc = null;
let isWithinSchool = false;
let unsubscribeTodayLog = null;

function getOrCreateDeviceId() {
  let deviceId = localStorage.getItem(STORAGE_KEYS.DEVICE_ID);
  if (!deviceId) {
    deviceId = "dev-" + Math.random().toString(36).substring(2, 12);
    localStorage.setItem(STORAGE_KEYS.DEVICE_ID, deviceId);
  }
  return deviceId;
}

function getDistanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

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

function judgeAttendanceStatus(nowDate, cutoffHHMM) {
  const [cutH, cutM] = cutoffHHMM.split(":").map(Number);
  const cutoffDate = new Date(nowDate);
  cutoffDate.setHours(cutH, cutM, 0, 0);
  return nowDate.getTime() > cutoffDate.getTime() ? "late" : "present";
}

// DOM 요소
const registerView = document.getElementById("registerView");
const checkinView = document.getElementById("checkinView");
const joinCodeInput = document.getElementById("joinCodeInput");
const studentSelect = document.getElementById("studentSelect");
const pinInput = document.getElementById("pinInput");
const registerBtn = document.getElementById("registerBtn");
const registerMsg = document.getElementById("registerMsg");

const studentSummary = document.getElementById("studentSummary");
const cutoffDisplay = document.getElementById("cutoffDisplay");
const locationStatus = document.getElementById("locationStatus");
const todayStatus = document.getElementById("todayStatus");
const checkinBtn = document.getElementById("checkinBtn");
const refreshLocBtn = document.getElementById("refreshLocBtn");
const checkinMsg = document.getElementById("checkinMsg");

function getClassById(classId) {
  return classesList.find((c) => c.classId === classId || c.id === classId) || null;
}

function getClassByJoinCode(code) {
  return classesList.find((c) => String(c.joinCode).trim() === code.trim()) || null;
}

function getBoundStudent() {
  const boundId = localStorage.getItem(STORAGE_KEYS.BOUND_STUDENT_ID);
  if (!boundId) return null;
  return studentsList.find((s) => s.id === boundId) || null;
}

function populateStudentSelectByCode() {
  const code = joinCodeInput.value.trim();
  const prevSelected = studentSelect.value;
  studentSelect.innerHTML = "";

  if (!code) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "먼저 반 코드를 입력해 주세요";
    studentSelect.appendChild(opt);
    return;
  }

  const matchedClass = getClassByJoinCode(code);
  if (!matchedClass) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "일치하는 반 코드가 없습니다 (예: 1-1, 2-1, 3-1)";
    studentSelect.appendChild(opt);
    return;
  }

  const classStudents = studentsList
    .filter((s) => s.classId === matchedClass.classId)
    .sort((a, b) => Number(a.number) - Number(b.number));

  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = `${matchedClass.className} 학생을 선택하세요`;
  studentSelect.appendChild(defaultOpt);

  if (classStudents.length === 0) {
    const emptyOpt = document.createElement("option");
    emptyOpt.value = "";
    emptyOpt.textContent = "등록된 학생 명단이 없습니다";
    studentSelect.appendChild(emptyOpt);
    return;
  }

  classStudents.forEach((st) => {
    const opt = document.createElement("option");
    opt.value = st.id;
    opt.textContent = `${st.number}번 ${st.name}`;
    if (st.id === prevSelected) opt.selected = true;
    studentSelect.appendChild(opt);
  });
  registerMsg.textContent = "";
}

joinCodeInput.addEventListener("input", populateStudentSelectByCode);

registerBtn.addEventListener("click", async () => {
  const code = joinCodeInput.value.trim();
  const matchedClass = getClassByJoinCode(code);
  const selectedId = studentSelect.value;
  const pin = pinInput.value.trim();

  if (!matchedClass) {
    registerMsg.textContent = "반 코드를 다시 확인해 주세요.";
    return;
  }

  const student = studentsList.find((s) => s.id === selectedId && s.classId === matchedClass.classId);
  if (!student) {
    registerMsg.textContent = "학생을 선택해 주세요.";
    return;
  }
  if (pin !== student.pin) {
    registerMsg.textContent = "초기 PIN이 일치하지 않습니다.";
    return;
  }
  if (student.deviceId && student.deviceId !== getOrCreateDeviceId()) {
    registerMsg.textContent = "이미 다른 기기에 등록된 학생입니다. 담임교사에게 기기 초기화를 요청하세요.";
    return;
  }

  const deviceId = getOrCreateDeviceId();
  await updateDoc(doc(db, "students", student.id), { deviceId });
  localStorage.setItem(STORAGE_KEYS.BOUND_STUDENT_ID, student.id);
  syncViewState();
});

function checkLocation() {
  locationStatus.textContent = "현재 위치 확인 중...";
  checkinBtn.disabled = true;
  isWithinSchool = false;

  if (!navigator.geolocation) {
    locationStatus.textContent = "이 기기에서는 위치 기능을 지원하지 않습니다.";
    return;
  }

  const targetLat = SCHOOL_GEO.schoolLat;
  const targetLng = SCHOOL_GEO.schoolLng;
  const radiusMeters = SCHOOL_GEO.radiusMeters;

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      const dist = getDistanceMeters(latitude, longitude, targetLat, targetLng);

      if (accuracy > 300) {
        locationStatus.textContent = `GPS 오차가 큽니다 (${Math.round(accuracy)}m). 실외나 창가에서 다시 확인해 주세요.`;
        return;
      }

      if (dist <= radiusMeters) {
        isWithinSchool = true;
        locationStatus.textContent = `당리중학교 반경 내 확인됨 (약 ${Math.round(dist)}m)`;
      } else {
        isWithinSchool = false;
        locationStatus.textContent = `당리중학교 반경 밖입니다 (기준 위치에서 약 ${Math.round(dist)}m)`;
      }
      updateCheckinButtonState();
    },
    (err) => {
      locationStatus.textContent = `위치를 가져올 수 없습니다 (${err.message}). 위치 권한을 허용해 주세요.`;
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

function updateCheckinButtonState() {
  const boundStudent = getBoundStudent();
  if (!boundStudent) return;

  const cls = getClassById(boundStudent.classId);
  const cutoff = (cls && cls.lateCutoffTime) || "08:30";
  cutoffDisplay.textContent = cutoff;

  if (todayLogDoc) {
    checkinBtn.disabled = true;
    checkinBtn.textContent = `등교 완료 (${todayLogDoc.checkedTime})`;
    todayStatus.innerHTML =
      todayLogDoc.status === "late"
        ? `<span class="status-badge late">지각 (${todayLogDoc.checkedTime})</span>`
        : `<span class="status-badge">출석 (${todayLogDoc.checkedTime})</span>`;
  } else {
    checkinBtn.textContent = "등교하기";
    checkinBtn.disabled = !isWithinSchool;
    todayStatus.textContent = "미체크";
  }
}

checkinBtn.addEventListener("click", async () => {
  const boundStudent = getBoundStudent();
  const currentDeviceId = getOrCreateDeviceId();

  if (!boundStudent || boundStudent.deviceId !== currentDeviceId) {
    checkinMsg.textContent = "등록된 기기 정보가 일치하지 않습니다.";
    return;
  }
  if (!isWithinSchool) {
    checkinMsg.textContent = "당리중학교 반경 안에 있을 때만 등교 체크가 가능합니다.";
    return;
  }
  if (todayLogDoc) {
    checkinMsg.textContent = "오늘은 이미 등교 체크를 완료했습니다.";
    updateCheckinButtonState();
    return;
  }

  const cls = getClassById(boundStudent.classId);
  const now = new Date();
  const todayStr = getTodayStr(now);
  const appliedCutoffTime = (cls && cls.lateCutoffTime) || "08:30";
  const status = judgeAttendanceStatus(now, appliedCutoffTime);
  const checkedTime = formatTimeHMS(now);
  const logDocId = `${boundStudent.classId}_${todayStr}_${boundStudent.id}`;

  const logPayload = {
    logId: logDocId,
    classId: boundStudent.classId,
    studentId: boundStudent.id,
    studentNumber: boundStudent.number,
    studentName: boundStudent.name,
    date: todayStr,
    checkedTime,
    checkedAtIso: now.toISOString(),
    status,
    appliedCutoffTime,
    checkedByDeviceId: currentDeviceId
  };

  await setDoc(doc(db, "attendanceLogs", logDocId), logPayload);
  checkinMsg.textContent =
    status === "late"
      ? `${checkedTime}에 체크되었습니다. (지각 기준 ${appliedCutoffTime} 초과)`
      : `${checkedTime}에 정상 출석 처리되었습니다.`;
});

refreshLocBtn.addEventListener("click", checkLocation);

function subscribeTodayLog(student) {
  if (unsubscribeTodayLog) unsubscribeTodayLog();
  const todayStr = getTodayStr();
  const q = query(
    logsCol,
    where("classId", "==", student.classId),
    where("studentId", "==", student.id),
    where("date", "==", todayStr)
  );
  unsubscribeTodayLog = onSnapshot(q, (snap) => {
    todayLogDoc = snap.empty ? null : snap.docs[0].data();
    updateCheckinButtonState();
  });
}

function syncViewState() {
  const boundStudent = getBoundStudent();
  const currentDeviceId = getOrCreateDeviceId();

  if (boundStudent && boundStudent.deviceId === currentDeviceId) {
    const cls = getClassById(boundStudent.classId);
    const classLabel = (cls && cls.className) || boundStudent.classId;
    registerView.classList.add("hidden");
    checkinView.classList.remove("hidden");
    studentSummary.textContent = `${classLabel} · ${boundStudent.number}번 ${boundStudent.name}`;
    subscribeTodayLog(boundStudent);
    updateCheckinButtonState();
    checkLocation();
  } else {
    if (unsubscribeTodayLog) unsubscribeTodayLog();
    todayLogDoc = null;
    localStorage.removeItem(STORAGE_KEYS.BOUND_STUDENT_ID);
    registerView.classList.remove("hidden");
    checkinView.classList.add("hidden");
    if (joinCodeInput.value.trim()) {
      populateStudentSelectByCode();
    }
  }
}

(function initStudent() {
  getOrCreateDeviceId();

  onSnapshot(classesCol, (cSnap) => {
    if (!cSnap.empty) {
      classesList = cSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (!registerView.classList.contains("hidden") && joinCodeInput.value.trim()) {
        populateStudentSelectByCode();
      }
      updateCheckinButtonState();
    }
  });

  onSnapshot(studentsCol, (sSnap) => {
    studentsList = sSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => Number(a.number) - Number(b.number));
    if (!registerView.classList.contains("hidden") && joinCodeInput.value.trim()) {
      populateStudentSelectByCode();
    }
    syncViewState();
  });
})();
