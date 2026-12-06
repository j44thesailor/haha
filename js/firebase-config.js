// Cấu hình Firebase (web). Các giá trị này CÔNG KHAI theo thiết kế của Firebase:
// bảo mật nằm ở Firestore Security Rules (firestore.rules) + Authorized domains, không phải ở việc giấu key.
// Nếu file này thiếu hoặc rỗng, app vẫn chạy bình thường ở chế độ chưa đăng nhập (không đồng bộ).
(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});
  Cal.firebaseConfig = {
    apiKey: "AIzaSyA6zmNryHNrh-7enJH1Euf0OjHc2bkzZWk",
    authDomain: "calendar-6f658.firebaseapp.com",
    projectId: "calendar-6f658",
    storageBucket: "calendar-6f658.firebasestorage.app",
    messagingSenderId: "598156073250",
    appId: "1:598156073250:web:0b1b2aad3d7d161744ed7b"
  };
})();
