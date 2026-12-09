// 본인의 Firebase 콘솔 -> 프로젝트 설정 -> 내 앱 -> SDK 설정 및 구성에서 복사한 값으로 교체하세요.
export const firebaseConfig = {
  apiKey: "AIzaSyAlC9z6Yb8LRhF5CMyvGKtC85hBBlEgOgA",
  authDomain: "dangni-attendance.firebaseapp.com",
  projectId: "dangni-attendance",
  storageBucket: "dangni-attendance.firebasestorage.app",
  messagingSenderId: "288905587106",
  appId: "1:288905587106:web:f4293b29ed42807fde2afb"
};

export const CLASS_ID = "class-1-1";

export const DEFAULT_CLASS_DOC = {
  classId: CLASS_ID,
  className: "1학년 1반",
  joinCode: "1-1",
  schoolLat: 35.1028,
  schoolLng: 128.9767,
  radiusMeters: 450,
  lateCutoffTime: "08:30"
};

export const INITIAL_STUDENTS = [
  { id: "s1", number: 1, name: "김민준", pin: "1111", deviceId: "" },
  { id: "s2", number: 2, name: "이서연", pin: "2222", deviceId: "" },
  { id: "s3", number: 3, name: "박도윤", pin: "3333", deviceId: "" },
  { id: "s4", number: 4, name: "최지우", pin: "4444", deviceId: "" }
];