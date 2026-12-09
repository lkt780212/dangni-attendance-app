// 학교 및 반 설정 (당리중학교 기준 설정 - 현장 테스트 후 좌표·반경 조정 가능)
const DEMO_CLASS = {
  classId: "class-1-1",
  className: "1학년 1반",
  joinCode: "1-1",
  // 당리중학교(부산 사하구 낙동대로356번길 22) 기준 위도·경도
  schoolLat: 35.1028,
  schoolLng: 128.9767,
  radiusMeters: 450, // 학교 반경 허용 거리(m)
  lateCutoffTime: "08:30" // 기본값 (교사 화면에서 변경 시 att_late_cutoff 우선 적용)
};

// 교사 화면에 저장된 명단이 없을 때 쓸 기본 학생 명단
const INITIAL_STUDENTS = [
  { id: "s1", number: 1, name: "김민준", pin: "1111" },
  { id: "s2", number: 2, name: "이서연", pin: "2222" },
  { id: "s3", number: 3, name: "박도윤", pin: "3333" },
  { id: "s4", number: 4, name: "최지우", pin: "4444" }
];

const STORAGE_KEYS = {
  DEVICE_ID: "att_device_id",
  BOUND_STUDENT: "att_bound_student",
  LOGS: "att_logs",
  STUDENTS: "att_students",
  CUTOFF: "att_late_cutoff"
};

// 교사 화면에서 관리 중인 최신 학생 명단 불러오기 (번호순 정렬)
function getStudentsList() {
  const raw = localStorage.getItem(STORAGE_KEYS.STUDENTS);
  if (!raw) {
    return [...INITIAL_STUDENTS].sort((a, b) => Number(a.number) - Number(b.number));
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...INITIAL_STUDENTS];
    return parsed.sort((a, b) => Number(a.number) - Number(b.number));
  } catch (e) {
    return [...INITIAL_STUDENTS];
  }
}

// 현재 적용할 지각 기준 시각 가져오기
function getCurrentCutoffTime() {
  return localStorage.getItem(STORAGE_KEYS.CUTOFF) || DEMO_CLASS.lateCutoffTime;
}

// 고유 기기 ID 생성 또는 불러오기
function getOrCreateDeviceId() {
  let deviceId = localStorage.getItem(STORAGE_KEYS.DEVICE_ID);
  if (!deviceId) {
    deviceId = "dev-" + Math.random().toString(36).substring(2, 12);
    localStorage.setItem(STORAGE_KEYS.DEVICE_ID, deviceId);
  }
  return deviceId;
}

// 두 좌표 간 거리 계산 (미터 단위, Haversine 공식)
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

// 오늘 날짜 문자열 (YYYY-MM-DD)
function getTodayStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// 시각 문자열 포맷 (HH:MM:SS)
function formatTimeHMS(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

// 지각 여부 판정 (현재 시각이 lateCutoffTime을 넘었는지 확인)
function judgeAttendanceStatus(nowDate, cutoffHHMM) {
  const [cutH, cutM] = cutoffHHMM.split(":").map(Number);
  const cutoffDate = new Date(nowDate);
  cutoffDate.setHours(cutH, cutM, 0, 0);
  return nowDate.getTime() > cutoffDate.getTime() ? "late" : "present";
}

function getLogs() {
  return JSON.parse(localStorage.getItem(STORAGE_KEYS.LOGS) || "[]");
}

function saveLog(log) {
  const logs = getLogs();
  logs.push(log);
  localStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(logs));
}

function findTodayLog(studentId, todayStr) {
  return getLogs().find((item) => item.studentId === studentId && item.date === todayStr);
}

// DOM 요소 참조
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

let isWithinSchool = false;

// 반 코드 입력 시 최신 학생 명단 채우기
function populateStudentSelectByCode() {
  const code = joinCodeInput.value.trim();
  const students = getStudentsList();
  studentSelect.innerHTML = "";

  if (code === DEMO_CLASS.joinCode) {
    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = "번호와 이름을 선택하세요";
    studentSelect.appendChild(defaultOpt);

    if (students.length === 0) {
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = "등록된 학생 명단이 없습니다";
      studentSelect.appendChild(emptyOpt);
      return;
    }

    students.forEach((st) => {
      const opt = document.createElement("option");
      opt.value = st.id;
      opt.textContent = `${st.number}번 ${st.name}`;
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

// 최초 1회 기기 등록 처리
registerBtn.addEventListener("click", () => {
  const code = joinCodeInput.value.trim();
  const selectedId = studentSelect.value;
  const pin = pinInput.value.trim();

  if (code !== DEMO_CLASS.joinCode) {
    registerMsg.textContent = "반 코드를 다시 확인해 주세요.";
    return;
  }

  const students = getStudentsList();
  const student = students.find((s) => s.id === selectedId);
  if (!student) {
    registerMsg.textContent = "학생을 선택해 주세요.";
    return;
  }
  if (pin !== student.pin) {
    registerMsg.textContent = `초기 PIN이 일치하지 않습니다. (테스트 PIN: ${student.pin})`;
    return;
  }

  const deviceId = getOrCreateDeviceId();
  const boundInfo = {
    studentId: student.id,
    number: student.number,
    name: student.name,
    classId: DEMO_CLASS.classId,
    className: DEMO_CLASS.className,
    deviceId,
    boundAt: new Date().toISOString()
  };

  localStorage.setItem(STORAGE_KEYS.BOUND_STUDENT, JSON.stringify(boundInfo));
  showCheckinScreen(boundInfo);
});

// 현재 위치 확인
function checkLocation() {
  locationStatus.textContent = "현재 위치 확인 중...";
  checkinBtn.disabled = true;
  isWithinSchool = false;

  if (!navigator.geolocation) {
    locationStatus.textContent = "이 기기에서는 위치 기능을 지원하지 않습니다.";
    return;
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      const dist = getDistanceMeters(
        latitude,
        longitude,
        DEMO_CLASS.schoolLat,
        DEMO_CLASS.schoolLng
      );

      if (accuracy > 300) {
        locationStatus.textContent = `GPS 오차가 큽니다 (${Math.round(accuracy)}m). 실외나 창가에서 다시 확인해 주세요.`;
        return;
      }

      if (dist <= DEMO_CLASS.radiusMeters) {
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
  const boundInfo = JSON.parse(localStorage.getItem(STORAGE_KEYS.BOUND_STUDENT) || "null");
  if (!boundInfo) return;

  cutoffDisplay.textContent = getCurrentCutoffTime();

  const todayLog = findTodayLog(boundInfo.studentId, getTodayStr());
  if (todayLog) {
    checkinBtn.disabled = true;
    checkinBtn.textContent = `등교 완료 (${todayLog.checkedTime})`;
    todayStatus.innerHTML =
      todayLog.status === "late"
        ? `<span class="status-badge late">지각 (${todayLog.checkedTime})</span>`
        : `<span class="status-badge">출석 (${todayLog.checkedTime})</span>`;
  } else {
    checkinBtn.textContent = "등교하기";
    checkinBtn.disabled = !isWithinSchool;
    todayStatus.textContent = "미체크";
  }
}

// 등교 버튼 클릭 처리
checkinBtn.addEventListener("click", () => {
  const boundInfo = JSON.parse(localStorage.getItem(STORAGE_KEYS.BOUND_STUDENT) || "null");
  const currentDeviceId = getOrCreateDeviceId();

  if (!boundInfo || boundInfo.deviceId !== currentDeviceId) {
    checkinMsg.textContent = "등록된 기기 정보가 일치하지 않습니다.";
    return;
  }
  if (!isWithinSchool) {
    checkinMsg.textContent = "당리중학교 반경 안에 있을 때만 등교 체크가 가능합니다.";
    return;
  }

  const now = new Date();
  const todayStr = getTodayStr(now);
  if (findTodayLog(boundInfo.studentId, todayStr)) {
    checkinMsg.textContent = "오늘은 이미 등교 체크를 완료했습니다.";
    updateCheckinButtonState();
    return;
  }

  const appliedCutoffTime = getCurrentCutoffTime();
  const status = judgeAttendanceStatus(now, appliedCutoffTime);
  const checkedTime = formatTimeHMS(now);

  const log = {
    logId: "log-" + Date.now(),
    classId: DEMO_CLASS.classId,
    studentId: boundInfo.studentId,
    studentNumber: boundInfo.number,
    studentName: boundInfo.name,
    date: todayStr,
    checkedTime,
    checkedAtIso: now.toISOString(),
    status,
    appliedCutoffTime,
    checkedByDeviceId: currentDeviceId
  };

  saveLog(log);
  updateCheckinButtonState();
  checkinMsg.textContent =
    status === "late"
      ? `${checkedTime}에 체크되었습니다. (지각 기준 ${appliedCutoffTime} 초과)`
      : `${checkedTime}에 정상 출석 처리되었습니다.`;
});

refreshLocBtn.addEventListener("click", checkLocation);

resetLocalBtn.addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEYS.BOUND_STUDENT);
  registerMsg.textContent = "";
  checkinMsg.textContent = "";
  showRegisterScreen();
});

// 다른 탭에서 교사 화면이 명단이나 기준 시각, 기기 등록을 바꿨을 때 반영
window.addEventListener("storage", (e) => {
  if (e.key === STORAGE_KEYS.STUDENTS) {
    if (!registerView.classList.contains("hidden") && joinCodeInput.value.trim()) {
      populateStudentSelectByCode();
    }
  }
  if (e.key === STORAGE_KEYS.CUTOFF || e.key === STORAGE_KEYS.LOGS) {
    updateCheckinButtonState();
  }
  if (e.key === STORAGE_KEYS.BOUND_STUDENT && !e.newValue) {
    showRegisterScreen();
  }
});

function showRegisterScreen() {
  registerView.classList.remove("hidden");
  checkinView.classList.add("hidden");
  getOrCreateDeviceId();
  if (joinCodeInput.value.trim()) {
    populateStudentSelectByCode();
  }
}

function showCheckinScreen(boundInfo) {
  registerView.classList.add("hidden");
  checkinView.classList.remove("hidden");
  studentSummary.textContent = `${boundInfo.className} · ${boundInfo.number}번 ${boundInfo.name}`;
  cutoffDisplay.textContent = getCurrentCutoffTime();
  updateCheckinButtonState();
  checkLocation();
}

// 초기 진입
(function init() {
  getOrCreateDeviceId();
  const boundInfo = JSON.parse(localStorage.getItem(STORAGE_KEYS.BOUND_STUDENT) || "null");
  if (boundInfo) {
    showCheckinScreen(boundInfo);
  } else {
    showRegisterScreen();
  }
})();
