import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  firebaseConfig,
  CLASS_ID,
  DEFAULT_CLASS_DOC
} from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const classRef = doc(db, "classes", CLASS_ID);
const studentsCol = collection(db, "students");
const logsCol = collection(db, "attendanceLogs");

const STORAGE_KEYS = {
  DEVICE_ID: "att_device_id",
  BOUND_STUDENT_ID: "att_bound_student_id"
};

let classData = { ...DEFAULT_CLASS_DOC };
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
const resetLocalBtn = document.getElementById("resetLocalBtn");
const checkinMsg = document.getElementById("checkinMsg");

function getBoundStudent() {
  const boundId = localStorage.getItem(STORAGE_KEYS.BOUND_STUDENT_ID);
  if (!boundId) return null;
  return studentsList.find((s) => s.id === boundId) || null;
}

function populateStudentSelectByCode() {
  const code = joinCodeInput.value.trim();
  const prevSelected = studentSelect.value;
  studentSelect.innerHTML = "";

  if (code === (classData.joinCode || DEFAULT_CLASS_DOC.joinCode)) {
    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = "번호와 이름을 선택하세요";
    studentSelect.appendChild(defaultOpt);

    if (studentsList.length === 0) {
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = "등록된 학생 명단이 없습니다";
      studentSelect.appendChild(emptyOpt);
      return;
    }

    studentsList.forEach((st) => {
      const opt = document.createElement("option");
      opt.value = st.id;
      opt.textContent = `${st.number}번 ${st.name}`;
      if (st.id === prevSelected) opt.selected = true;
      studentSelect.appendChild(opt);
    });
    registerMsg.textContent = "";
  } else {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "일치하는 반 코드가 없습니다 (테스트 코드: 1-1)";
    studentSelect.appendChild(opt);
  }
}

joinCodeInput.addEventListener("input", populateStudentSelectByCode);

registerBtn.addEventListener("click", async () => {
  const code = joinCodeInput.value.trim();
  const selectedId = studentSelect.value;
  const pin = pinInput.value.trim();

  if (code !== (classData.joinCode || DEFAULT_CLASS_DOC.joinCode)) {
    registerMsg.textContent = "반 코드를 다시 확인해 주세요.";
    return;
  }

  const student = studentsList.find((s) => s.id === selectedId);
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

  const targetLat = classData.schoolLat ?? DEFAULT_CLASS_DOC.schoolLat;
  const targetLng = classData.schoolLng ?? DEFAULT_CLASS_DOC.schoolLng;
  const radiusMeters = classData.radiusMeters ?? DEFAULT_CLASS_DOC.radiusMeters;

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

  const cutoff = classData.lateCutoffTime || DEFAULT_CLASS_DOC.lateCutoffTime;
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

  const now = new Date();
  const todayStr = getTodayStr(now);
  const appliedCutoffTime = classData.lateCutoffTime || DEFAULT_CLASS_DOC.lateCutoffTime;
  const status = judgeAttendanceStatus(now, appliedCutoffTime);
  const checkedTime = formatTimeHMS(now);
  const logDocId = `${CLASS_ID}_${todayStr}_${boundStudent.id}`;

  const logPayload = {
    logId: logDocId,
    classId: CLASS_ID,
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

resetLocalBtn.addEventListener("click", async () => {
  const boundId = localStorage.getItem(STORAGE_KEYS.BOUND_STUDENT_ID);
  if (boundId) {
    await updateDoc(doc(db, "students", boundId), { deviceId: "" }).catch(() => {});
  }
  localStorage.removeItem(STORAGE_KEYS.BOUND_STUDENT_ID);
  registerMsg.textContent = "";
  checkinMsg.textContent = "";
  syncViewState();
});

function subscribeTodayLog(studentId) {
  if (unsubscribeTodayLog) unsubscribeTodayLog();
  const todayStr = getTodayStr();
  const q = query(
    logsCol,
    where("classId", "==", CLASS_ID),
    where("studentId", "==", studentId),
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
    registerView.classList.add("hidden");
    checkinView.classList.remove("hidden");
    studentSummary.textContent = `${classData.className || DEFAULT_CLASS_DOC.className} · ${boundStudent.number}번 ${boundStudent.name}`;
    subscribeTodayLog(boundStudent.id);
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

(async function initStudent() {
  getOrCreateDeviceId();

  const snap = await getDoc(classRef);
  if (snap.exists()) {
    classData = { ...DEFAULT_CLASS_DOC, ...snap.data() };
  }

  onSnapshot(classRef, (cSnap) => {
    if (cSnap.exists()) {
      classData = { ...DEFAULT_CLASS_DOC, ...cSnap.data() };
      updateCheckinButtonState();
    }
  });

  const sq = query(studentsCol, where("classId", "==", CLASS_ID));
  onSnapshot(sq, (sSnap) => {
    studentsList = sSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => Number(a.number) - Number(b.number));
    if (!registerView.classList.contains("hidden") && joinCodeInput.value.trim()) {
      populateStudentSelectByCode();
    }
    syncViewState();
  });
})();
