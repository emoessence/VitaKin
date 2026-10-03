// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyDKRxoGUk-bCucaPT_gAFF52XdM0k9a4GQ",
  authDomain: "vitakin.firebaseapp.com",
  projectId: "vitakin",
  storageBucket: "vitakin.firebasestorage.app",
  messagingSenderId: "605098119022",
  appId: "1:605098119022:web:5a485c59e0f1105d033b7f"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
