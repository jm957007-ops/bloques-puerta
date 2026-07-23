// firebase.js
// Conexión al proyecto "control citas por bloque"

import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDhmqabH1Y8NCrL3gGqdocdNDK8Dl079KU",
  authDomain: "control-citas-por-bloque.firebaseapp.com",
  projectId: "control-citas-por-bloque",
  storageBucket: "control-citas-por-bloque.firebasestorage.app",
  messagingSenderId: "727165387424",
  appId: "1:727165387424:web:446eedd278a7ed7f55bfc5",
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);