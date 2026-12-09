// 본인의 Firebase 콘솔 -> 프로젝트 설정 -> 내 앱 -> SDK 설정 및 구성에서 복사한 값으로 유지하세요.
export const firebaseConfig = {
  apiKey: "AIzaSyAlC9z6Yb8LRhF5CMyvGKtC85hBBlEgOgA",
  authDomain: "dangni-attendance.firebaseapp.com",
  projectId: "dangni-attendance",
  storageBucket: "dangni-attendance.firebasestorage.app",
  messagingSenderId: "288905587106",
  appId: "1:288905587106:web:f4293b29ed42807fde2afb"
};

// 당리중학교 기준 좌표/반경 (필요 시 현장 값으로 조정)
export const SCHOOL_GEO = {
  schoolLat: 35.1028,
  schoolLng: 128.9767,
  radiusMeters: 450
};

export const DEFAULT_CLASSES = [
  {
    classId: "class-1-1",
    grade: 1,
    classNum: 1,
    className: "1학년 1반",
    joinCode: "1-1",
    lateCutoffTime: "08:30"
  },
  {
    classId: "class-1-2",
    grade: 1,
    classNum: 2,
    className: "1학년 2반",
    joinCode: "1-2",
    lateCutoffTime: "08:30"
  },
  {
    classId: "class-2-1",
    grade: 2,
    classNum: 1,
    className: "2학년 1반",
    joinCode: "2-1",
    lateCutoffTime: "08:30"
  },
  {
    classId: "class-3-1",
    grade: 3,
    classNum: 1,
    className: "3학년 1반",
    joinCode: "3-1",
    lateCutoffTime: "08:30"
  }
];

export const INITIAL_STUDENTS = [
  { id: "s1", classId: "class-1-1", number: 1, name: "김민준", pin: "1111", deviceId: "" },
  { id: "s2", classId: "class-1-1", number: 2, name: "이서연", pin: "2222", deviceId: "" },
  { id: "s3", classId: "class-1-1", number: 3, name: "박도윤", pin: "3333", deviceId: "" },
  { id: "s4", classId: "class-1-1", number: 4, name: "최지우", pin: "4444", deviceId: "" },
  { id: "s201", classId: "class-2-1", number: 1, name: "강하준", pin: "2101", deviceId: "" },
  { id: "s301", classId: "class-3-1", number: 1, name: "윤지호", pin: "3101", deviceId: "" }
];
